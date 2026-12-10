use crate::provider::{read_json, send_request};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use futures_util::StreamExt;
use reqwest::Client;
use serde::Serialize;
use serde_json::{json, Value};
use sparta_core::{checked_url, AppError, VideoGenerationRequest};
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::time::Duration;
use tokio_util::sync::CancellationToken;

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum VideoProgressEvent {
    Queued { label: String },
    Running { label: String, pct: f32 },
    Downloading { label: String },
    Done { asset_id: String, video_path: String },
}

pub trait VideoProgressSink: Send + Sync {
    fn emit(&self, event: VideoProgressEvent);
}

async fn sleep_cancelable(dur: Duration, cancel: &CancellationToken) -> Result<(), AppError> {
    tokio::select! {
        _ = cancel.cancelled() => Err(AppError::Cancelled),
        _ = tokio::time::sleep(dur) => Ok(()),
    }
}

async fn stream_response_to_disk(
    response: reqwest::Response,
    dest_path: &Path,
    cancel: &CancellationToken,
) -> Result<(String, u64), AppError> {
    if !response.status().is_success() {
        return Err(AppError::Provider(format!(
            "No se pudo descargar el video generado (HTTP {}).",
            response.status().as_u16()
        )));
    }
    let mime = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .filter(|s| s.starts_with("video/"))
        .unwrap_or("video/mp4")
        .to_string();

    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| AppError::Io(format!("No se pudo crear carpeta de video: {e}")))?;
    }
    let tmp_path = dest_path.with_extension("tmp");
    let mut file = File::create(&tmp_path)
        .map_err(|e| AppError::Io(format!("No se pudo crear archivo de video: {e}")))?;
    let mut byte_stream = response.bytes_stream();
    let mut total_bytes: u64 = 0;

    loop {
        let next = tokio::select! {
            _ = cancel.cancelled() => {
                drop(file);
                let _ = fs::remove_file(&tmp_path);
                return Err(AppError::Cancelled);
            }
            chunk = byte_stream.next() => chunk,
        };
        let Some(chunk_res) = next else {
            break;
        };
        let chunk = chunk_res.map_err(|_| {
            let _ = fs::remove_file(&tmp_path);
            AppError::Provider("Se interrumpió la descarga del video generado.".to_string())
        })?;
        file.write_all(&chunk).map_err(|e| {
            let _ = fs::remove_file(&tmp_path);
            AppError::Io(format!("Error escribiendo video en disco: {e}"))
        })?;
        total_bytes += chunk.len() as u64;
    }

    drop(file);
    fs::rename(&tmp_path, dest_path)
        .or_else(|_| {
            let _ = fs::remove_file(dest_path);
            fs::rename(&tmp_path, dest_path)
        })
        .map_err(|e| {
            let _ = fs::remove_file(&tmp_path);
            AppError::Io(format!("No se pudo guardar video en disco: {e}"))
        })?;

    Ok((mime, total_bytes))
}

async fn download_video_url_to_disk(
    client: &Client,
    url: &str,
    headers: &[(&str, &str)],
    dest_path: &Path,
    cancel: &CancellationToken,
) -> Result<(String, u64), AppError> {
    let mut req = client.get(url);
    for (k, v) in headers {
        req = req.header(*k, *v);
    }
    let response = tokio::select! {
        _ = cancel.cancelled() => return Err(AppError::Cancelled),
        res = send_request(req, Some(Duration::from_secs(180)), "Descarga de video IA") => res?,
    };
    stream_response_to_disk(response, dest_path, cancel).await
}

/// Generates an AI video clip using the provider key from the OS keyring and
/// streams the resulting MP4/WebM directly to `dest_path` on disk.
pub async fn generate_video_to_disk(
    client: &Client,
    request: &VideoGenerationRequest,
    api_key: &str,
    dest_path: &Path,
    sink: &dyn VideoProgressSink,
    cancel: &CancellationToken,
) -> Result<(String, u64), AppError> {
    if cancel.is_cancelled() {
        return Err(AppError::Cancelled);
    }
    if request.prompt.trim().is_empty() || request.prompt.chars().count() > 4_000 {
        return Err(AppError::InvalidRequest(
            "Escribe una descripción válida de hasta 4 000 caracteres.".to_string(),
        ));
    }
    let base = checked_url(&request.base_url)?;
    let aspect = match request.aspect_ratio.as_str() {
        "9:16" => "9:16",
        "1:1" => "1:1",
        _ => "16:9",
    };

    // 1. Google Veo (veo or gemini with veo model)
    if request.kind == "veo"
        || (request.kind == "gemini" && request.model_id.to_ascii_lowercase().contains("veo"))
    {
        if api_key.is_empty() {
            return Err(AppError::MissingKey);
        }
        sink.emit(VideoProgressEvent::Queued {
            label: "Enviando escena a Google Veo…".to_string(),
        });
        let mut url = reqwest::Url::parse(&format!("{base}/models"))
            .map_err(|_| AppError::InvalidRequest("La URL base no es válida.".to_string()))?;
        url.path_segments_mut()
            .map_err(|_| AppError::InvalidRequest("La URL del proveedor no admite esta ruta.".to_string()))?
            .push(&format!("{}:predictLongRunning", request.model_id));
        let duration_secs = request.duration_seconds.round().clamp(4.0, 8.0) as u32;
        let body = json!({
            "instances": [{ "prompt": request.prompt }],
            "parameters": {
                "aspectRatio": aspect,
                "durationSeconds": duration_secs
            }
        });
        let response = tokio::select! {
            _ = cancel.cancelled() => return Err(AppError::Cancelled),
            res = send_request(
                client.post(url).header("x-goog-api-key", api_key).json(&body),
                Some(Duration::from_secs(60)),
                "Google Veo",
            ) => res?,
        };
        let mut op = read_json(response, "Google Veo").await?;
        let op_name = op.get("name").and_then(Value::as_str).map(str::to_string);

        for attempt in 0..60u32 {
            if op.get("done").and_then(Value::as_bool).unwrap_or(false) {
                break;
            }
            let Some(ref name) = op_name else { break };
            let secs = (attempt + 1) * 4;
            sink.emit(VideoProgressEvent::Running {
                label: format!("Renderizando en Google Veo ({secs}s)…"),
                pct: ((attempt as f32 / 60.0) * 90.0).min(90.0),
            });
            sleep_cancelable(Duration::from_secs(4), cancel).await?;
            let poll_url = format!("{base}/{}", name.trim_start_matches('/'));
            let poll_res = tokio::select! {
                _ = cancel.cancelled() => return Err(AppError::Cancelled),
                res = send_request(
                    client.get(&poll_url).header("x-goog-api-key", api_key),
                    Some(Duration::from_secs(30)),
                    "Google Veo",
                ) => res?,
            };
            op = read_json(poll_res, "Google Veo").await?;
        }

        if let Some(err_msg) = op.pointer("/error/message").and_then(Value::as_str) {
            return Err(AppError::Provider(err_msg.to_string()));
        }
        let video_uri = op
            .pointer("/response/generateVideoResponse/generatedSamples/0/video/uri")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                AppError::Provider("Google Veo terminó sin devolver una URL de video.".to_string())
            })?;
        sink.emit(VideoProgressEvent::Downloading {
            label: "Descargando clip de Google Veo…".to_string(),
        });
        return download_video_url_to_disk(
            client,
            video_uri,
            &[("x-goog-api-key", api_key)],
            dest_path,
            cancel,
        )
        .await;
    }

    // 2. Fal.ai Queue API
    if request.kind == "fal" {
        if api_key.is_empty() {
            return Err(AppError::MissingKey);
        }
        sink.emit(VideoProgressEvent::Queued {
            label: "Encolando escena en Fal.ai…".to_string(),
        });
        let auth_val = format!("Key {api_key}");
        let duration_str = (request.duration_seconds.round().clamp(5.0, 10.0) as u32).to_string();
        let submit_url = format!("{base}/{}", request.model_id.trim_start_matches('/'));
        let submit_res = tokio::select! {
            _ = cancel.cancelled() => return Err(AppError::Cancelled),
            res = send_request(
                client
                    .post(&submit_url)
                    .header("Authorization", &auth_val)
                    .json(&json!({
                        "prompt": request.prompt,
                        "aspect_ratio": aspect,
                        "duration": duration_str
                    })),
                Some(Duration::from_secs(60)),
                "Fal.ai",
            ) => res?,
        };
        let queued = read_json(submit_res, "Fal.ai").await?;
        if let Some(video_url) = queued.pointer("/video/url").and_then(Value::as_str) {
            sink.emit(VideoProgressEvent::Downloading {
                label: "Descargando clip de Fal.ai…".to_string(),
            });
            return download_video_url_to_disk(client, video_url, &[], dest_path, cancel).await;
        }
        if let (Some(status_url), Some(response_url)) = (
            queued.get("status_url").and_then(Value::as_str),
            queued.get("response_url").and_then(Value::as_str),
        ) {
            for attempt in 0..75u32 {
                let secs = (attempt + 1) * 4;
                sink.emit(VideoProgressEvent::Running {
                    label: format!("Renderizando en Fal.ai ({secs}s)…"),
                    pct: ((attempt as f32 / 75.0) * 90.0).min(90.0),
                });
                sleep_cancelable(Duration::from_secs(4), cancel).await?;
                let status_res = tokio::select! {
                    _ = cancel.cancelled() => return Err(AppError::Cancelled),
                    res = send_request(
                        client.get(status_url).header("Authorization", &auth_val),
                        Some(Duration::from_secs(30)),
                        "Fal.ai",
                    ) => res?,
                };
                let status_json = read_json(status_res, "Fal.ai").await?;
                match status_json.get("status").and_then(Value::as_str) {
                    Some("COMPLETED") => {
                        let result_res = tokio::select! {
                            _ = cancel.cancelled() => return Err(AppError::Cancelled),
                            res = send_request(
                                client.get(response_url).header("Authorization", &auth_val),
                                Some(Duration::from_secs(30)),
                                "Fal.ai",
                            ) => res?,
                        };
                        let result_json = read_json(result_res, "Fal.ai").await?;
                        if let Some(video_url) = result_json.pointer("/video/url").and_then(Value::as_str) {
                            sink.emit(VideoProgressEvent::Downloading {
                                label: "Descargando clip de Fal.ai…".to_string(),
                            });
                            return download_video_url_to_disk(client, video_url, &[], dest_path, cancel).await;
                        }
                        break;
                    }
                    Some("FAILED") => {
                        return Err(AppError::Provider(
                            "Fal.ai reportó un error al renderizar esta escena.".to_string(),
                        ));
                    }
                    _ => {}
                }
            }
        }
        return Err(AppError::Provider(
            "Fal.ai no devolvió un video descargable a tiempo.".to_string(),
        ));
    }

    // 3. Runway API
    if request.kind == "runway" {
        if api_key.is_empty() {
            return Err(AppError::MissingKey);
        }
        sink.emit(VideoProgressEvent::Queued {
            label: "Enviando tarea a Runway…".to_string(),
        });
        let ratio = match aspect {
            "9:16" => "720:1280",
            "1:1" => "960:960",
            _ => "1280:720",
        };
        let duration = if request.duration_seconds >= 8.0 { 10 } else { 5 };
        let submit_res = tokio::select! {
            _ = cancel.cancelled() => return Err(AppError::Cancelled),
            res = send_request(
                client
                    .post(format!("{base}/text_to_video"))
                    .bearer_auth(api_key)
                    .header("X-Runway-Version", "2024-11-06")
                    .json(&json!({
                        "model": request.model_id,
                        "promptText": request.prompt,
                        "ratio": ratio,
                        "duration": duration
                    })),
                Some(Duration::from_secs(60)),
                "Runway",
            ) => res?,
        };
        let created = read_json(submit_res, "Runway").await?;
        let task_id = created
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| AppError::Provider("Runway no devolvió un ID de tarea.".to_string()))?;

        for attempt in 0..75u32 {
            let secs = (attempt + 1) * 4;
            sink.emit(VideoProgressEvent::Running {
                label: format!("Renderizando en Runway ({secs}s)…"),
                pct: ((attempt as f32 / 75.0) * 90.0).min(90.0),
            });
            sleep_cancelable(Duration::from_secs(4), cancel).await?;
            let poll_res = tokio::select! {
                _ = cancel.cancelled() => return Err(AppError::Cancelled),
                res = send_request(
                    client
                        .get(format!("{base}/tasks/{task_id}"))
                        .bearer_auth(api_key)
                        .header("X-Runway-Version", "2024-11-06"),
                    Some(Duration::from_secs(30)),
                    "Runway",
                ) => res?,
            };
            let task = read_json(poll_res, "Runway").await?;
            match task.get("status").and_then(Value::as_str) {
                Some("SUCCEEDED") => {
                    if let Some(video_url) = task.pointer("/output/0").and_then(Value::as_str) {
                        sink.emit(VideoProgressEvent::Downloading {
                            label: "Descargando clip de Runway…".to_string(),
                        });
                        return download_video_url_to_disk(client, video_url, &[], dest_path, cancel).await;
                    }
                    break;
                }
                Some("FAILED") => {
                    let failure = task
                        .get("failure")
                        .and_then(Value::as_str)
                        .unwrap_or("Runway falló al generar esta escena.");
                    return Err(AppError::Provider(failure.to_string()));
                }
                _ => {}
            }
        }
        return Err(AppError::Provider(
            "La tarea de Runway excedió el tiempo de espera.".to_string(),
        ));
    }

    // 4. Local Video / OpenAI-compatible (/videos/generations)
    sink.emit(VideoProgressEvent::Running {
        label: "Generando video en servidor compatible / local…".to_string(),
        pct: 20.0,
    });
    let mut builder = client
        .post(format!("{base}/videos/generations"))
        .json(&json!({
            "model": request.model_id,
            "prompt": request.prompt,
            "aspect_ratio": aspect,
            "duration": request.duration_seconds
        }));
    if !api_key.is_empty() {
        builder = builder.bearer_auth(api_key);
    }
    let response = tokio::select! {
        _ = cancel.cancelled() => return Err(AppError::Cancelled),
        res = send_request(builder, Some(Duration::from_secs(180)), "Servidor de video") => res?,
    };
    let is_direct_video = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|ct| ct.starts_with("video/"));
    if is_direct_video {
        return stream_response_to_disk(response, dest_path, cancel).await;
    }
    let payload = read_json(response, "Servidor de video").await?;
    if let Some(direct_url) = payload
        .get("url")
        .or_else(|| payload.get("video_url"))
        .or_else(|| payload.pointer("/data/0/url"))
        .and_then(Value::as_str)
    {
        let auth_header = format!("Bearer {api_key}");
        let headers: Vec<(&str, &str)> = if api_key.is_empty() {
            vec![]
        } else {
            vec![("Authorization", auth_header.as_str())]
        };
        sink.emit(VideoProgressEvent::Downloading {
            label: "Descargando video generado…".to_string(),
        });
        return download_video_url_to_disk(client, direct_url, &headers, dest_path, cancel).await;
    }
    if let Some(b64) = payload
        .get("b64_json")
        .or_else(|| payload.pointer("/data/0/b64_json"))
        .and_then(Value::as_str)
    {
        let clean = b64.split_once(',').map(|(_, b)| b).unwrap_or(b64);
        let bytes = BASE64
            .decode(clean)
            .map_err(|_| AppError::Provider("No se pudo decodificar el video base64.".to_string()))?;
        if let Some(parent) = dest_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| AppError::Io(format!("No se pudo crear carpeta de video: {e}")))?;
        }
        fs::write(dest_path, &bytes)
            .map_err(|e| AppError::Io(format!("No se pudo escribir video en disco: {e}")))?;
        return Ok(("video/mp4".to_string(), bytes.len() as u64));
    }

    Err(AppError::Provider(
        "El endpoint de video no devolvió un archivo MP4, URL ni base64 válido.".to_string(),
    ))
}
