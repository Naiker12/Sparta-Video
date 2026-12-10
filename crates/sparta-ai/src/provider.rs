use crate::prompts::build_system_prompt;
use crate::sse::{
    parse_anthropic_sse_data, parse_gemini_sse_data, parse_openai_sse_data, ParsedDelta, SseParser,
    ToolCallDelta,
};
use futures_util::StreamExt;
use reqwest::{Client, RequestBuilder, Response};
use serde_json::{json, Value};
use sparta_core::{
    checked_url, provider_error, AppError, ChatEvent, ChatPhase, ChatRequest, ProviderModel,
    ProviderRequest,
};
use std::collections::BTreeMap;
use std::time::{Duration, Instant};
use tokio_util::sync::CancellationToken;

const CHUNK_TIMEOUT: Duration = Duration::from_secs(30);

pub trait EventSink: Send + Sync {
    fn emit(&self, event: ChatEvent);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProviderFamily {
    OpenAiCompat,
    Anthropic,
    Gemini,
}

impl ProviderFamily {
    pub fn from_kind(kind: &str) -> Result<Self, AppError> {
        match kind {
            "anthropic" => Ok(Self::Anthropic),
            "gemini" => Ok(Self::Gemini),
            "openai" | "compatible" | "groq" | "deepseek" | "openrouter" | "mistral" => {
                Ok(Self::OpenAiCompat)
            }
            _ => Err(AppError::InvalidRequest(
                "Este proveedor todavía no admite chat de texto.".to_string(),
            )),
        }
    }
}

pub fn build_http_client(version: &str) -> Result<Client, AppError> {
    Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .pool_idle_timeout(Duration::from_secs(90))
        .tcp_keepalive(Duration::from_secs(30))
        .http2_adaptive_window(true)
        .user_agent(format!("SpartaVideo/{version}"))
        .build()
        .map_err(|_| AppError::Io("No se pudo iniciar el cliente HTTP.".to_string()))
}

pub async fn send_request(
    builder: RequestBuilder,
    timeout: Option<Duration>,
    service: &str,
) -> Result<Response, AppError> {
    let builder = match timeout {
        Some(t) => builder.timeout(t),
        None => builder,
    };
    builder.send().await.map_err(|error| {
        if error.is_timeout() {
            AppError::Provider(format!("{service} tardó demasiado en responder."))
        } else if error.is_connect() {
            AppError::Provider(format!(
                "No se pudo conectar con {service}. Revisa la URL y la red."
            ))
        } else {
            AppError::Provider(format!("Falló la comunicación con {service}."))
        }
    })
}

pub async fn read_json(response: Response, service: &str) -> Result<Value, AppError> {
    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|_| AppError::Provider(format!("No se pudo leer la respuesta de {service}.")))?;
    let body = serde_json::from_str::<Value>(&text).unwrap_or(Value::Null);
    if !status.is_success() {
        return Err(AppError::Provider(provider_error(status, &body)));
    }
    if body.is_null() {
        return Err(AppError::Provider(format!(
            "{service} devolvió una respuesta que no es JSON."
        )));
    }
    Ok(body)
}

/// Detects responses that are HTTP 200 but carry no text because of safety filters or limits.
pub fn blocked_reason(kind: &str, payload: &Value) -> Option<String> {
    let reason = match kind {
        "gemini" => payload
            .pointer("/promptFeedback/blockReason")
            .or_else(|| payload.pointer("/candidates/0/finishReason"))
            .and_then(Value::as_str)
            .filter(|reason| {
                matches!(
                    *reason,
                    "SAFETY" | "BLOCKLIST" | "PROHIBITED_CONTENT" | "OTHER" | "RECITATION"
                )
            }),
        "anthropic" => payload
            .get("stop_reason")
            .and_then(Value::as_str)
            .filter(|reason| *reason == "refusal"),
        _ => payload
            .pointer("/choices/0/finish_reason")
            .and_then(Value::as_str)
            .filter(|reason| *reason == "content_filter"),
    }?;
    Some(format!(
        "El proveedor bloqueó la respuesta por sus políticas de contenido ({reason}). Reformula la solicitud."
    ))
}

pub fn validate_chat_request(request: &ChatRequest) -> Result<ProviderFamily, AppError> {
    let family = ProviderFamily::from_kind(&request.kind)?;
    if request.model_id.trim().is_empty()
        || !matches!(request.mode.as_str(), "create" | "edit")
        || !matches!(request.depth.as_str(), "concise" | "balanced" | "deep")
        || request.messages.is_empty()
        || request.messages.len() > 40
        || request.messages.iter().any(|message| {
            !matches!(message.role.as_str(), "user" | "assistant")
                || message.content.trim().is_empty()
                || message.content.chars().count() > 20_000
        })
    {
        return Err(AppError::InvalidRequest(
            "La solicitud de chat no es válida o supera el límite de contexto.".to_string(),
        ));
    }
    let total_chars: usize = request
        .messages
        .iter()
        .map(|message| message.content.chars().count())
        .sum();
    if total_chars > 80_000 || request.project_context.chars().count() > 20_000 {
        return Err(AppError::InvalidRequest(
            "El contexto es demasiado grande. Inicia un chat nuevo o reduce el texto.".to_string(),
        ));
    }
    Ok(family)
}

fn timeline_edit_tool_parameters() -> Value {
    let op_types = [
        "add_marker",
        "split_clip",
        "delete_clip",
        "move_clip",
        "set_clip_volume",
        "set_clip_opacity",
        "add_track",
        "set_clip_fades",
        "set_clip_transform",
        "set_clip_blend",
        "duplicate_clip",
        "pack_clips",
        "set_sequence",
        "add_text_clip",
        "generate_subtitles",
        "ripple_trim",
        "set_clip_speed",
        "add_adjustment_layer",
        "set_clip_effect",
        "remove_clip_effect",
        "set_clip_crop",
        "freeze_frame",
        "auto_balance_audio",
        "auto_scene_markers",
    ];
    let item_props = json!({
        "type": { "type": "string", "enum": op_types },
        "clipId": { "type": "string" },
        "trackId": { "type": "string" },
        "time": { "type": "number" },
        "start": { "type": "number" },
        "duration": { "type": "number" },
        "edge": { "type": "string", "enum": ["start", "end"] },
        "delta": { "type": "number" },
        "speed": { "type": "number" },
        "preservePitch": { "type": "boolean" },
        "effectId": { "type": "string" },
        "enabled": { "type": "boolean" },
        "l": { "type": "number" },
        "t": { "type": "number" },
        "r": { "type": "number" },
        "b": { "type": "number" },
        "label": { "type": "string" },
        "text": { "type": "string" },
        "presetId": { "type": "string" },
        "volume": { "type": "number" },
        "opacity": { "type": "number" },
        "fadeIn": { "type": "number" },
        "fadeOut": { "type": "number" },
        "width": { "type": "integer" },
        "height": { "type": "integer" },
        "frameRate": { "type": "integer" },
        "kind": { "type": "string", "enum": ["video", "audio"] }
    });
    json!({
        "type": "object",
        "properties": {
            "title": { "type": "string", "description": "Título corto de la propuesta de edición" },
            "summary": { "type": "string", "description": "Resumen breve de los cambios" },
            "operations": {
                "type": "array",
                "description": "Lista ordenada de operaciones reales sobre la línea de tiempo de Sparta Video",
                "items": {
                    "type": "object",
                    "properties": item_props,
                    "required": ["type"]
                }
            }
        },
        "required": ["title", "summary", "operations"]
    })
}

fn build_chat_http_request(
    client: &Client,
    family: ProviderFamily,
    base: &str,
    api_key: &str,
    request: &ChatRequest,
    stream: bool,
) -> Result<RequestBuilder, AppError> {
    let system = build_system_prompt(&request.mode, &request.depth, &request.project_context);
    let messages: Vec<Value> = request
        .messages
        .iter()
        .map(|message| json!({"role": message.role, "content": message.content}))
        .collect();
    let enable_edit_tool = stream && request.mode == "edit";

    let (url, body) = match family {
        ProviderFamily::Anthropic => {
            let mut body = json!({
                "model": request.model_id,
                "max_tokens": 2048,
                "system": system,
                "messages": messages,
            });
            if stream {
                body["stream"] = json!(true);
            }
            if enable_edit_tool {
                body["tools"] = json!([{
                    "name": "propose_timeline_edits",
                    "description": "Propone ediciones concretas y aplicables sobre la línea de tiempo del proyecto actual usando IDs reales de clips.",
                    "input_schema": timeline_edit_tool_parameters()
                }]);
            }
            (format!("{base}/messages"), body)
        }
        ProviderFamily::Gemini => {
            let mut url = reqwest::Url::parse(&format!("{base}/models"))
                .map_err(|_| AppError::InvalidRequest("La URL base no es válida.".to_string()))?;
            let action = if stream {
                "streamGenerateContent"
            } else {
                "generateContent"
            };
            url.path_segments_mut()
                .map_err(|_| {
                    AppError::InvalidRequest("La URL del proveedor no admite esta ruta.".to_string())
                })?
                .push(&format!("{}:{action}", request.model_id));
            if stream {
                url.query_pairs_mut().append_pair("alt", "sse");
            }
            let contents: Vec<Value> = request
                .messages
                .iter()
                .map(|message| {
                    json!({
                        "role": if message.role == "assistant" { "model" } else { "user" },
                        "parts": [{"text": message.content}]
                    })
                })
                .collect();
            let mut generation_config = json!({ "maxOutputTokens": 4096 });
            if supports_gemini_thinking(&request.model_id) {
                generation_config["thinkingConfig"] = json!({
                    "includeThoughts": true
                });
            }
            let mut body = json!({
                "systemInstruction": {"parts": [{"text": system}]},
                "contents": contents,
                "generationConfig": generation_config
            });
            if enable_edit_tool {
                body["tools"] = json!([{
                    "functionDeclarations": [{
                        "name": "propose_timeline_edits",
                        "description": "Propone ediciones concretas y aplicables sobre la línea de tiempo del proyecto actual usando IDs reales de clips.",
                        "parameters": timeline_edit_tool_parameters()
                    }]
                }]);
            }
            (url.to_string(), body)
        }
        ProviderFamily::OpenAiCompat => {
            let url = reqwest::Url::parse(&format!("{base}/chat/completions"))
                .map_err(|_| AppError::InvalidRequest("La URL base no es válida.".to_string()))?;
            let mut chat_messages = vec![json!({"role": "system", "content": system})];
            chat_messages.extend(messages);
            let reasoning_model = request.kind == "openai"
                && (request.model_id.starts_with("o1")
                    || request.model_id.starts_with("o3")
                    || request.model_id.starts_with("o4")
                    || request.model_id.starts_with("gpt-5"));
            let mut body = json!({
                "model": request.model_id,
                "messages": chat_messages,
                "temperature": 0.6,
                "max_tokens": 2048,
            });
            if stream {
                body["stream"] = json!(true);
            }
            if reasoning_model {
                if let Some(object) = body.as_object_mut() {
                    object.remove("temperature");
                    object.remove("max_tokens");
                }
                body["max_completion_tokens"] = json!(2048);
                body["reasoning_effort"] = json!(match request.depth.as_str() {
                    "concise" => "low",
                    "deep" => "high",
                    _ => "medium",
                });
            }
            let is_lm_studio_local = request.kind == "compatible"
                && reqwest::Url::parse(base).ok().is_some_and(|url| {
                    matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
                        && url.port() == Some(1234)
                });
            if is_lm_studio_local {
                body["reasoning_effort"] = json!("none");
            } else if enable_edit_tool && request.kind != "compatible" {
                body["tools"] = json!([{
                    "type": "function",
                    "function": {
                        "name": "propose_timeline_edits",
                        "description": "Propone ediciones concretas y aplicables sobre la línea de tiempo del proyecto actual usando IDs reales de clips.",
                        "parameters": timeline_edit_tool_parameters()
                    }
                }]);
            }
            (url.to_string(), body)
        }
    };

    let mut builder = client.post(url).json(&body);
    match family {
        ProviderFamily::OpenAiCompat if !api_key.is_empty() => {
            builder = builder.bearer_auth(api_key);
        }
        ProviderFamily::Anthropic => {
            builder = builder
                .header("x-api-key", api_key)
                .header("anthropic-version", "2023-06-01");
        }
        ProviderFamily::Gemini if !api_key.is_empty() => {
            builder = builder.header("x-goog-api-key", api_key);
        }
        _ => {}
    }
    Ok(builder)
}

/// Streams a chat response from the configured provider, emitting real lifecycle phases,
/// incremental text/reasoning deltas, usage metrics, and honoring cancellation.
pub async fn stream_chat(
    client: &Client,
    request: &ChatRequest,
    api_key: &str,
    request_id: String,
    sink: &dyn EventSink,
    cancel: &CancellationToken,
) -> Result<String, AppError> {
    if cancel.is_cancelled() {
        return Err(AppError::Cancelled);
    }

    let family = validate_chat_request(request)?;
    let base = checked_url(&request.base_url)?;
    if request.kind != "compatible" && api_key.is_empty() {
        return Err(AppError::MissingKey);
    }

    let approx_tokens = (request.project_context.chars().count() / 4).max(1);
    sink.emit(ChatEvent::Started {
        request_id: request_id.clone(),
    });
    sink.emit(ChatEvent::Phase {
        phase: ChatPhase::ReadingContext,
        detail: Some(format!("~{approx_tokens} tokens")),
    });

    let builder = build_chat_http_request(client, family, &base, api_key, request, true)?;
    sink.emit(ChatEvent::Phase {
        phase: ChatPhase::WaitingProvider,
        detail: Some(request.model_id.clone()),
    });

    let started_at = Instant::now();
    let response = tokio::select! {
        _ = cancel.cancelled() => return Err(AppError::Cancelled),
        res = send_request(builder, None, "El proveedor de IA") => res?,
    };

    let status = response.status();
    if !status.is_success() {
        let text = response.text().await.unwrap_or_default();
        let body = serde_json::from_str::<Value>(&text).unwrap_or(Value::Null);
        return Err(AppError::Provider(provider_error(status, &body)));
    }

    let mut parser = SseParser::default();
    let mut byte_stream = response.bytes_stream();
    let mut full_text = String::new();
    let mut pending_tools: BTreeMap<usize, (String, String, Option<Value>, bool)> = BTreeMap::new();
    let mut first_token_ms: Option<u64> = None;
    let mut finish_reason = String::from("stop");
    let mut input_tokens: u32 = 0;
    let mut output_tokens: u32 = 0;

    let accumulate_tools = |tools: Vec<ToolCallDelta>,
                            map: &mut BTreeMap<usize, (String, String, Option<Value>, bool)>,
                            sink: &dyn EventSink,
                            req_id: &str| {
        for tc in tools {
            let entry = map
                .entry(tc.index)
                .or_insert_with(|| (String::new(), String::new(), None, false));
            if let Some(name) = tc.name {
                entry.0 = name;
            }
            if !entry.3 && !entry.0.is_empty() {
                entry.3 = true;
                sink.emit(ChatEvent::ToolStarted {
                    call_id: format!("{req_id}-tool-{}", tc.index),
                    name: entry.0.clone(),
                });
            }
            if let Some(chunk) = tc.arguments_chunk {
                entry.1.push_str(&chunk);
            }
            if let Some(complete) = tc.complete_arguments {
                entry.2 = Some(complete);
            }
        }
    };

    let parse_fn: fn(&str) -> Option<ParsedDelta> = match family {
        ProviderFamily::OpenAiCompat => parse_openai_sse_data,
        ProviderFamily::Anthropic => parse_anthropic_sse_data,
        ProviderFamily::Gemini => parse_gemini_sse_data,
    };

    loop {
        let next_chunk = tokio::select! {
            _ = cancel.cancelled() => return Err(AppError::Cancelled),
            chunk = tokio::time::timeout(CHUNK_TIMEOUT, byte_stream.next()) => {
                match chunk {
                    Ok(item) => item,
                    Err(_) => return Err(AppError::Provider("El proveedor dejó de enviar datos durante la respuesta.".to_string())),
                }
            }
        };

        let Some(chunk_res) = next_chunk else {
            break;
        };
        let bytes = chunk_res
            .map_err(|_| AppError::Provider("Se interrumpió la recepción del stream.".to_string()))?;
        let text_chunk = String::from_utf8_lossy(&bytes);

        for data in parser.push(&text_chunk) {
            if let Some(delta) = parse_fn(&data) {
                if let Some(reasoning) = delta.reasoning {
                    sink.emit(ChatEvent::Reasoning { text: reasoning });
                }
                if let Some(text) = delta.text {
                    if first_token_ms.is_none() {
                        first_token_ms = Some(started_at.elapsed().as_millis() as u64);
                        sink.emit(ChatEvent::Phase {
                            phase: ChatPhase::Generating,
                            detail: None,
                        });
                    }
                    full_text.push_str(&text);
                    sink.emit(ChatEvent::Text { delta: text });
                }
                if !delta.tool_calls.is_empty() {
                    if first_token_ms.is_none() {
                        first_token_ms = Some(started_at.elapsed().as_millis() as u64);
                        sink.emit(ChatEvent::Phase {
                            phase: ChatPhase::Generating,
                            detail: None,
                        });
                    }
                    accumulate_tools(delta.tool_calls, &mut pending_tools, sink, &request_id);
                }
                if let Some(reason) = delta.finish_reason {
                    finish_reason = reason;
                }
                if let Some(t) = delta.input_tokens {
                    input_tokens = t;
                }
                if let Some(t) = delta.output_tokens {
                    output_tokens = t;
                }
                if delta.done {
                    break;
                }
            }
        }
    }

    for data in parser.finish() {
        if let Some(delta) = parse_fn(&data) {
            if let Some(text) = delta.text {
                full_text.push_str(&text);
                sink.emit(ChatEvent::Text { delta: text });
            }
            if !delta.tool_calls.is_empty() {
                accumulate_tools(delta.tool_calls, &mut pending_tools, sink, &request_id);
            }
            if let Some(reason) = delta.finish_reason {
                finish_reason = reason;
            }
        }
    }

    let mut emitted_tool_summary: Option<String> = None;
    for (_idx, (name, raw_args, complete_args, _announced)) in pending_tools {
        if name.is_empty() {
            continue;
        }
        let args = complete_args.unwrap_or_else(|| {
            serde_json::from_str::<Value>(&raw_args).unwrap_or_else(|_| json!({ "raw": raw_args }))
        });
        if emitted_tool_summary.is_none() {
            let title = args.get("title").and_then(Value::as_str).unwrap_or(&name);
            let summary = args.get("summary").and_then(Value::as_str).unwrap_or("");
            emitted_tool_summary = Some(if summary.is_empty() {
                title.to_string()
            } else {
                format!("{title}\n\n{summary}")
            });
        }
        sink.emit(ChatEvent::ToolCall {
            name,
            arguments: args,
        });
    }

    if full_text.trim().is_empty() {
        if let Some(summary_text) = emitted_tool_summary {
            full_text = summary_text;
        } else {
            return Err(AppError::Provider(
                "El proveedor no devolvió texto. Revisa el modelo y los permisos de la cuenta."
                    .to_string(),
            ));
        }
    }

    sink.emit(ChatEvent::Usage {
        input_tokens,
        output_tokens,
        ms_to_first_token: first_token_ms.unwrap_or_else(|| started_at.elapsed().as_millis() as u64),
    });
    sink.emit(ChatEvent::Done { finish_reason });

    Ok(full_text.trim().to_string())
}

/// Non-streaming chat completion (kept for backwards compatibility with `chat_with_provider`).
pub async fn chat_once(
    client: &Client,
    request: &ChatRequest,
    api_key: &str,
) -> Result<String, AppError> {
    let family = validate_chat_request(request)?;
    let base = checked_url(&request.base_url)?;
    if request.kind != "compatible" && api_key.is_empty() {
        return Err(AppError::MissingKey);
    }

    let builder = build_chat_http_request(client, family, &base, api_key, request, false)?;
    let response = send_request(builder, Some(Duration::from_secs(120)), "El proveedor de IA").await?;
    let payload = read_json(response, "El proveedor de IA").await?;
    if let Some(reason) = blocked_reason(&request.kind, &payload) {
        return Err(AppError::Provider(reason));
    }

    let text = match family {
        ProviderFamily::Anthropic => payload
            .get("content")
            .and_then(Value::as_array)
            .map(|parts| {
                parts
                    .iter()
                    .filter_map(|part| part.get("text").and_then(Value::as_str))
                    .collect::<Vec<_>>()
                    .join("")
            }),
        ProviderFamily::Gemini => payload
            .pointer("/candidates/0/content/parts")
            .and_then(Value::as_array)
            .map(|parts| {
                parts
                    .iter()
                    .filter_map(|part| part.get("text").and_then(Value::as_str))
                    .collect::<Vec<_>>()
                    .join("")
            }),
        ProviderFamily::OpenAiCompat => payload
            .pointer("/choices/0/message/content")
            .and_then(Value::as_str)
            .map(str::to_string),
    };
    text.filter(|text| !text.trim().is_empty())
        .map(|text| text.trim().to_string())
        .ok_or_else(|| {
            AppError::Provider(
                "El proveedor no devolvió texto. Revisa el modelo y los permisos de la cuenta."
                    .to_string(),
            )
        })
}

pub async fn list_models(
    client: &Client,
    request: &ProviderRequest,
    api_key: &str,
) -> Result<Vec<ProviderModel>, AppError> {
    let base = checked_url(&request.base_url)?;

    let mut builder = match request.kind.as_str() {
        "openai" | "compatible" | "groq" | "deepseek" | "mistral" => {
            client.get(format!("{base}/models"))
        }
        "openrouter" => client.get(format!("{base}/models?output_modalities=all")),
        "anthropic" => client.get(format!("{base}/models?limit=1000")),
        "gemini" => client.get(format!("{base}/models?pageSize=1000")),
        "elevenlabs" => client.get(format!("{base}/models")),
        _ => {
            return Err(AppError::InvalidRequest(
                "El tipo de proveedor no está admitido.".to_string(),
            ))
        }
    };

    match request.kind.as_str() {
        "openai" | "compatible" | "groq" | "deepseek" | "openrouter" | "mistral"
            if !api_key.is_empty() =>
        {
            builder = builder.bearer_auth(api_key);
        }
        "elevenlabs" => {
            if api_key.is_empty() {
                return Err(AppError::InvalidRequest(
                    "Escribe la clave API para este proveedor.".to_string(),
                ));
            }
            builder = builder.header("xi-api-key", api_key);
        }
        "anthropic" => {
            if api_key.is_empty() {
                return Err(AppError::InvalidRequest(
                    "Escribe la clave API para este proveedor.".to_string(),
                ));
            }
            builder = builder
                .header("x-api-key", api_key)
                .header("anthropic-version", "2023-06-01");
        }
        "gemini" if !api_key.is_empty() => {
            builder = builder.header("x-goog-api-key", api_key);
        }
        _ => {}
    }

    let response = send_request(builder, Some(Duration::from_secs(20)), "El proveedor").await?;
    let body = read_json(response, "El proveedor").await?;

    let rows = if request.kind == "gemini" {
        body.get("models")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    } else if request.kind == "elevenlabs" {
        body.as_array().cloned().unwrap_or_default()
    } else {
        body.get("data")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };

    let mut models: Vec<ProviderModel> = rows
        .iter()
        .filter_map(|row| {
            let raw_id = row
                .get("id")
                .or_else(|| row.get("model_id"))
                .or_else(|| row.get("name"))?
                .as_str()?;
            let id = raw_id.strip_prefix("models/").unwrap_or(raw_id).to_string();
            if id.is_empty() {
                return None;
            }
            let name = row
                .get("displayName")
                .or_else(|| row.get("display_name"))
                .or_else(|| row.get("name"))
                .and_then(Value::as_str)
                .unwrap_or(&id)
                .to_string();
            let methods = row
                .get("supportedGenerationMethods")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let method_names: Vec<&str> = methods.iter().filter_map(Value::as_str).collect();
            let capabilities = if request.kind == "gemini" {
                gemini_capabilities(&id, &method_names)
            } else if request.kind == "elevenlabs" {
                let mut result = Vec::new();
                if row
                    .get("can_do_text_to_speech")
                    .and_then(Value::as_bool)
                    .unwrap_or(false)
                    || row
                        .get("can_do_voice_conversion")
                        .and_then(Value::as_bool)
                        .unwrap_or(false)
                {
                    result.push("voice".to_string());
                }
                result
            } else if request.kind == "openrouter" {
                let outputs = row
                    .pointer("/architecture/output_modalities")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                let mut result = Vec::new();
                for output in outputs.iter().filter_map(Value::as_str) {
                    match output {
                        "text" => result.push("text".to_string()),
                        "image" => result.push("image".to_string()),
                        "audio" => result.push("audio".to_string()),
                        "video" => result.push("video".to_string()),
                        _ => {}
                    }
                }
                if result.is_empty() {
                    infer_capabilities(&request.kind, &id)
                } else {
                    result
                }
            } else {
                infer_capabilities(&request.kind, &id)
            };
            if capabilities.is_empty() {
                return None;
            }
            Some(ProviderModel {
                id,
                name,
                capabilities,
            })
        })
        .collect();
    if request.kind == "elevenlabs" {
        models.push(ProviderModel {
            id: "eleven_text_to_sound_v2".to_string(),
            name: "Eleven Text to Sound v2".to_string(),
            capabilities: vec!["audio".to_string()],
        });
        models.push(ProviderModel {
            id: "eleven_text_to_sound_v3".to_string(),
            name: "Eleven Text to Sound v3".to_string(),
            capabilities: vec!["audio".to_string()],
        });
    }
    Ok(models)
}

pub fn supports_gemini_thinking(model_id: &str) -> bool {
    let id = model_id.to_ascii_lowercase();
    if id.contains("gemma") || id.contains("-image") || id.contains("tts") || id.contains("imagen") || id.contains("veo") || id.contains("lyria") {
        return false;
    }
    id.contains("gemini-2.5-") || id.contains("gemini-3") || id.contains("thinking")
}

fn gemini_capabilities(id: &str, methods: &[&str]) -> Vec<String> {
    let id = id.to_ascii_lowercase();
    let has = |m: &str| methods.iter().any(|x| x.eq_ignore_ascii_case(m));

    // 1) Imagen (endpoint :predict)
    if id.contains("imagen") {
        return vec!["image".to_string()];
    }
    // 2) Nano Banana: Gemini models with image output via generateContent
    //    (gemini-3.1-flash-image, gemini-3-pro-image, gemini-3.1-flash-lite-image, gemini-2.5-flash-image, *-image-preview...)
    if id.contains("-image") {
        return vec!["image".to_string()];
    }
    // 3) Gemini TTS (generateContent with audio output)
    if id.contains("tts") {
        return vec!["voice".to_string()];
    }
    // 4) Veo (predictLongRunning)
    if id.contains("veo") || has("predictLongRunning") {
        return vec!["video".to_string()];
    }
    // 5) Lyria music generation (Gemini API audio/music)
    if id.contains("lyria") {
        return vec!["audio".to_string()];
    }
    // 6) Embeddings, AQA, moderation: not usable for any app task
    if id.contains("embedding") || id.starts_with("aqa") || id.contains("moderation") {
        return vec![];
    }
    // 6) Text
    if has("generateContent") {
        return vec!["text".to_string()];
    }
    vec![]
}

pub fn infer_capabilities(kind: &str, model_id: &str) -> Vec<String> {
    let id = model_id.to_ascii_lowercase();
    if id.contains("embedding") || id.contains("moderation") || id.starts_with("aqa") {
        return vec![];
    }
    let mut capabilities = Vec::new();
    if id.contains("dall-e")
        || id.contains("gpt-image")
        || id.contains("imagen")
        || id.contains("-image")
        || id.contains("flux")
        || id.contains("stable-diffusion")
        || id.contains("image-gen")
    {
        capabilities.push("image".to_string());
    }
    if id.contains("sora") || id.contains("veo") || id.contains("video") {
        capabilities.push("video".to_string());
    }
    if id.contains("tts") || id.contains("speech") || id.contains("voice") {
        capabilities.push("voice".to_string());
    }
    if id.contains("text-to-sound")
        || id.contains("sound-generation")
        || id.contains("sound-effects")
        || id.contains("stable-audio")
        || id.contains("music-gen")
        || id.contains("audio-gen")
        || id.contains("eleven_text_to_sound")
    {
        capabilities.push("audio".to_string());
    }
    if id.contains("transcri") || id.contains("whisper") {
        capabilities.push("transcription".to_string());
    }
    if kind == "gemini" && capabilities.is_empty() {
        capabilities.push("text".to_string());
    }
    if capabilities.is_empty() {
        capabilities.push("text".to_string());
    }
    capabilities
}

#[cfg(test)]
mod tests {
    use super::*;
    use sparta_core::ChatMessage;
    use std::sync::Mutex;

    struct VecSink(Mutex<Vec<ChatEvent>>);
    impl EventSink for VecSink {
        fn emit(&self, event: ChatEvent) {
            self.0.lock().unwrap().push(event);
        }
    }

    #[test]
    fn blocked_responses_are_detected() {
        assert!(
            blocked_reason("gemini", &json!({"promptFeedback": {"blockReason": "SAFETY"}}))
                .is_some()
        );
        assert!(
            blocked_reason("openai", &json!({"choices": [{"finish_reason": "content_filter"}]}))
                .is_some()
        );
        assert!(
            blocked_reason("openai", &json!({"choices": [{"finish_reason": "stop"}]}))
                .is_none()
        );
        assert!(blocked_reason("anthropic", &json!({"stop_reason": "end_turn"})).is_none());
    }

    #[test]
    fn infers_capabilities_from_model_ids() {
        assert_eq!(infer_capabilities("openai", "gpt-4o"), vec!["text"]);
        assert!(infer_capabilities("openai", "text-embedding-3-large").is_empty());
        assert_eq!(
            infer_capabilities("openai", "whisper-1"),
            vec!["transcription"]
        );
        assert!(infer_capabilities("openai", "gpt-image-1").contains(&"image".to_string()));
        assert!(infer_capabilities("openai", "tts-1").contains(&"voice".to_string()));
    }

    #[test]
    fn gemini_nano_banana_is_image_not_text() {
        for id in [
            "gemini-3.1-flash-image",
            "gemini-3-pro-image",
            "gemini-3.1-flash-lite-image",
            "gemini-2.5-flash-image",
            "gemini-3-pro-image-preview",
        ] {
            assert_eq!(
                gemini_capabilities(id, &["generateContent"]),
                vec!["image"],
                "{id}"
            );
        }
        assert_eq!(
            gemini_capabilities("imagen-4.0-generate-001", &["predict"]),
            vec!["image"]
        );
        assert_eq!(
            gemini_capabilities("gemini-2.5-flash-preview-tts", &["generateContent"]),
            vec!["voice"]
        );
        assert_eq!(
            gemini_capabilities("veo-3.0-generate-001", &["predictLongRunning"]),
            vec!["video"]
        );
        assert_eq!(
            gemini_capabilities("lyria-3-clip-preview", &["generateContent"]),
            vec!["audio"]
        );
        assert_eq!(
            gemini_capabilities("lyria-002", &["predict"]),
            vec!["audio"]
        );
        assert!(gemini_capabilities("gemini-embedding-001", &["embedContent"]).is_empty());
        assert!(gemini_capabilities("aqa", &["generateAnswer"]).is_empty());
        assert_eq!(
            gemini_capabilities("gemini-2.5-flash", &["generateContent"]),
            vec!["text"]
        );
    }

    #[test]
    fn gemini_thinking_detection_matches_2_5_and_3_only() {
        assert!(supports_gemini_thinking("gemini-2.5-flash"));
        assert!(supports_gemini_thinking("gemini-2.5-pro"));
        assert!(supports_gemini_thinking("gemini-3-flash-preview"));
        assert!(supports_gemini_thinking("gemini-2.0-flash-thinking-exp"));
        assert!(!supports_gemini_thinking("gemma-4-26b-a4b-it"));
        assert!(!supports_gemini_thinking("gemini-2.0-flash"));
        assert!(!supports_gemini_thinking("gemini-2.5-flash-image"));
        assert!(!supports_gemini_thinking("gemini-2.5-flash-preview-tts"));
    }

    #[tokio::test]
    async fn stream_chat_honors_pre_cancelled_token() {
        let client = build_http_client("test").unwrap();
        let req = ChatRequest {
            request_id: Some("req-1".to_string()),
            profile_id: "p1".to_string(),
            kind: "openai".to_string(),
            base_url: "https://api.openai.com/v1".to_string(),
            model_id: "gpt-4o".to_string(),
            messages: vec![ChatMessage {
                role: "user".to_string(),
                content: "Hola".to_string(),
            }],
            project_context: "Proyecto: Demo".to_string(),
            mode: "edit".to_string(),
            depth: "balanced".to_string(),
        };
        let sink = VecSink(Mutex::new(Vec::new()));
        let cancel = CancellationToken::new();
        cancel.cancel();

        let err = stream_chat(&client, &req, "sk-test", "req-1".to_string(), &sink, &cancel)
            .await
            .unwrap_err();
        assert_eq!(err, AppError::Cancelled);
        assert!(sink.0.lock().unwrap().is_empty());
    }
}
