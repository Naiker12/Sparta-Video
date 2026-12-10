use crate::provider::{read_json, send_request};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use reqwest::Client;
use serde_json::{json, Value};
use sparta_core::{
    checked_url, provider_error, AppError, AudioGenerationRequest, ElevenLabsVoice,
    GeminiTtsRequest, GeneratedMediaResult, ImageGenerationRequest,
};
use std::time::Duration;

pub async fn list_elevenlabs_voices(
    client: &Client,
    base_url: &str,
    api_key: &str,
) -> Result<Vec<ElevenLabsVoice>, AppError> {
    let base = checked_url(base_url)?;
    let api_root = base.strip_suffix("/v1").unwrap_or(&base);
    let response = send_request(
        client
            .get(format!("{api_root}/v2/voices?page_size=100"))
            .header("xi-api-key", api_key),
        Some(Duration::from_secs(20)),
        "ElevenLabs",
    )
    .await?;
    let body = read_json(response, "ElevenLabs").await?;
    let voices = body
        .get("voices")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
        .iter()
        .filter_map(|voice| {
            Some(ElevenLabsVoice {
                id: voice.get("voice_id")?.as_str()?.to_string(),
                name: voice.get("name")?.as_str()?.to_string(),
                category: voice
                    .get("category")
                    .and_then(Value::as_str)
                    .map(str::to_string),
            })
        })
        .collect();
    Ok(voices)
}

pub async fn generate_elevenlabs_audio(
    client: &Client,
    request: &AudioGenerationRequest,
    api_key: &str,
) -> Result<String, AppError> {
    if request.text.trim().is_empty() || request.text.chars().count() > 10_000 {
        return Err(AppError::InvalidRequest(
            "Escribe un texto o una descripción de hasta 10 000 caracteres.".to_string(),
        ));
    }
    if !matches!(request.task.as_str(), "voice" | "audio") {
        return Err(AppError::InvalidRequest(
            "La tarea de audio no está admitida.".to_string(),
        ));
    }
    if request.task == "voice"
        && request
            .voice_id
            .as_deref()
            .unwrap_or_default()
            .trim()
            .is_empty()
    {
        return Err(AppError::InvalidRequest(
            "Selecciona una voz para generar la narración.".to_string(),
        ));
    }
    if request.task == "audio"
        && request
            .duration_seconds
            .is_some_and(|duration| !(0.5..=30.0).contains(&duration))
    {
        return Err(AppError::InvalidRequest(
            "La duración del efecto debe estar entre 0,5 y 30 segundos.".to_string(),
        ));
    }
    let is_sound_model = matches!(
        request.model_id.as_str(),
        "eleven_text_to_sound_v2" | "eleven_text_to_sound_v3"
    );
    if (request.task == "audio") != is_sound_model {
        return Err(AppError::InvalidRequest(
            "El modelo seleccionado no corresponde a la tarea de audio.".to_string(),
        ));
    }
    let base = checked_url(&request.base_url)?;
    let mut url = if request.task == "voice" {
        let mut url = reqwest::Url::parse(&format!("{base}/text-to-speech")).map_err(|_| {
            AppError::InvalidRequest("La URL de generación no es válida.".to_string())
        })?;
        url.path_segments_mut()
            .map_err(|_| {
                AppError::InvalidRequest("La URL del proveedor no admite esta ruta.".to_string())
            })?
            .push(request.voice_id.as_deref().unwrap_or_default());
        url
    } else {
        reqwest::Url::parse(&format!("{base}/sound-generation")).map_err(|_| {
            AppError::InvalidRequest("La URL de generación no es válida.".to_string())
        })?
    };
    url.query_pairs_mut()
        .append_pair("output_format", "mp3_44100_128");
    let mut payload = json!({ "text": request.text, "model_id": request.model_id });
    if request.task == "audio" {
        if let Some(duration) = request.duration_seconds {
            payload["duration_seconds"] = json!(duration);
        }
    }
    let response = send_request(
        client.post(url).header("xi-api-key", api_key).json(&payload),
        Some(Duration::from_secs(90)),
        "ElevenLabs",
    )
    .await?;
    let status = response.status();
    if !status.is_success() {
        let text = response.text().await.unwrap_or_default();
        let body = serde_json::from_str::<Value>(&text).unwrap_or(Value::Null);
        return Err(AppError::Provider(provider_error(status, &body)));
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|_| AppError::Provider("No se pudo leer el audio generado.".to_string()))?;
    if bytes.is_empty() || bytes.len() > 25 * 1024 * 1024 {
        return Err(AppError::Provider(
            "El audio está vacío o supera el límite de 25 MB.".to_string(),
        ));
    }
    Ok(BASE64.encode(bytes))
}

/// Generates an image natively from Rust (bypasses WebView CSP and reads keys from keyring).
pub async fn generate_image(
    client: &Client,
    request: &ImageGenerationRequest,
    api_key: &str,
) -> Result<GeneratedMediaResult, AppError> {
    if request.prompt.trim().is_empty() || request.prompt.chars().count() > 4_000 {
        return Err(AppError::InvalidRequest(
            "El prompt de imagen no es válido o supera los 4 000 caracteres.".to_string(),
        ));
    }
    let base = checked_url(&request.base_url)?;
    let aspect = match request.aspect_ratio.as_str() {
        "9:16" | "16:9" | "1:1" => request.aspect_ratio.as_str(),
        _ => "16:9",
    };

    if request.kind == "gemini" {
        if api_key.is_empty() {
            return Err(AppError::MissingKey);
        }
        if request.model_id.to_ascii_lowercase().contains("imagen") {
            let mut url = reqwest::Url::parse(&format!("{base}/models"))
                .map_err(|_| AppError::InvalidRequest("La URL base no es válida.".to_string()))?;
            url.path_segments_mut()
                .map_err(|_| {
                    AppError::InvalidRequest("La URL del proveedor no admite esta ruta.".to_string())
                })?
                .push(&format!("{}:predict", request.model_id));
            let payload = json!({
                "instances": [{ "prompt": request.prompt }],
                "parameters": { "sampleCount": 1, "aspectRatio": aspect }
            });
            let response = send_request(
                client.post(url).header("x-goog-api-key", api_key).json(&payload),
                Some(Duration::from_secs(90)),
                "Google Imagen",
            )
            .await?;
            let body = read_json(response, "Google Imagen").await?;
            let pred = body
                .pointer("/predictions/0")
                .ok_or_else(|| AppError::Provider("Google Imagen no devolvió ninguna imagen.".to_string()))?;
            let b64 = pred
                .get("bytesBase64Encoded")
                .and_then(Value::as_str)
                .ok_or_else(|| AppError::Provider("Google Imagen no devolvió ninguna imagen.".to_string()))?;
            let mime = pred
                .get("mimeType")
                .and_then(Value::as_str)
                .unwrap_or("image/png");
            let ext = if mime.contains("jpeg") || mime.contains("jpg") {
                "jpg"
            } else {
                "png"
            };
            return Ok(GeneratedMediaResult {
                data_base64: b64.to_string(),
                mime_type: mime.to_string(),
                extension: ext.to_string(),
            });
        }

        let mut url = reqwest::Url::parse(&format!("{base}/models"))
            .map_err(|_| AppError::InvalidRequest("La URL base no es válida.".to_string()))?;
        url.path_segments_mut()
            .map_err(|_| {
                AppError::InvalidRequest("La URL del proveedor no admite esta ruta.".to_string())
            })?
            .push(&format!("{}:generateContent", request.model_id));
        let mut parts: Vec<Value> = Vec::with_capacity(request.reference_images.len() + 1);
        for reference in &request.reference_images {
            let clean_b64 = reference
                .data_base64
                .split_once(',')
                .map(|(_, b)| b)
                .unwrap_or(&reference.data_base64);
            if !clean_b64.is_empty() {
                parts.push(json!({
                    "inlineData": {
                        "mimeType": reference.mime_type,
                        "data": clean_b64
                    }
                }));
            }
        }
        parts.push(json!({
            "text": request.prompt
        }));
        let payload = json!({
            "contents": [{ "role": "user", "parts": parts }],
            "generationConfig": {
                "responseModalities": ["TEXT", "IMAGE"],
                "imageConfig": { "aspectRatio": aspect }
            }
        });
        let response = send_request(
            client.post(url).header("x-goog-api-key", api_key).json(&payload),
            Some(Duration::from_secs(90)),
            "Gemini Image",
        )
        .await?;
        let body = read_json(response, "Gemini Image").await?;
        let inline = body
            .pointer("/candidates/0/content/parts")
            .and_then(Value::as_array)
            .and_then(|parts| {
                parts
                    .iter()
                    .find_map(|p| p.get("inlineData").filter(|d| d.get("data").and_then(Value::as_str).is_some()))
            })
            .ok_or_else(|| AppError::Provider("Gemini no devolvió una imagen en la respuesta.".to_string()))?;
        let data = inline
            .get("data")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let mime = inline
            .get("mimeType")
            .and_then(Value::as_str)
            .unwrap_or("image/png");
        let ext = if mime.contains("jpeg") || mime.contains("jpg") {
            "jpg"
        } else {
            "png"
        };
        return Ok(GeneratedMediaResult {
            data_base64: data.to_string(),
            mime_type: mime.to_string(),
            extension: ext.to_string(),
        });
    }

    if matches!(request.kind.as_str(), "openai" | "compatible") {
        let lower_model = request.model_id.to_ascii_lowercase();
        let is_gpt_image = lower_model.contains("gpt-image");
        let size = if is_gpt_image {
            match aspect {
                "9:16" => "1024x1536",
                "16:9" => "1536x1024",
                _ => "1024x1024",
            }
        } else {
            match aspect {
                "9:16" => "1024x1792",
                "16:9" => "1792x1024",
                _ => "1024x1024",
            }
        };
        let mut payload = json!({
            "model": request.model_id,
            "prompt": request.prompt,
            "n": 1,
            "size": size
        });
        // gpt-image-* always returns b64_json and rejects `response_format`
        if !is_gpt_image {
            payload["response_format"] = json!("b64_json");
        }
        let mut builder = client.post(format!("{base}/images/generations")).json(&payload);
        if !api_key.is_empty() {
            builder = builder.bearer_auth(api_key);
        }
        let response = send_request(builder, Some(Duration::from_secs(90)), "Motor de imágenes").await?;
        let body = read_json(response, "Motor de imágenes").await?;
        if let Some(b64) = body.pointer("/data/0/b64_json").and_then(Value::as_str) {
            return Ok(GeneratedMediaResult {
                data_base64: b64.to_string(),
                mime_type: "image/png".to_string(),
                extension: "png".to_string(),
            });
        }
        return Err(AppError::Provider(
            "El motor de imágenes no devolvió datos base64.".to_string(),
        ));
    }

    if request.kind == "openrouter" {
        if api_key.is_empty() {
            return Err(AppError::MissingKey);
        }
        let payload = json!({
            "model": request.model_id,
            "messages": [{ "role": "user", "content": request.prompt }],
            "modalities": ["image", "text"],
            "image_config": { "aspect_ratio": aspect }
        });
        let response = send_request(
            client
                .post(format!("{base}/chat/completions"))
                .bearer_auth(api_key)
                .header("HTTP-Referer", "https://sparta.video")
                .header("X-Title", "Sparta Video")
                .json(&payload),
            Some(Duration::from_secs(90)),
            "OpenRouter Image",
        )
        .await?;
        let body = read_json(response, "OpenRouter Image").await?;
        let img_url = body
            .pointer("/choices/0/message/images/0/image_url/url")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                AppError::Provider("OpenRouter no devolvió una imagen en la respuesta.".to_string())
            })?;
        if let Some((header, b64)) = img_url.split_once(',') {
            let mime = header
                .strip_prefix("data:")
                .and_then(|s| s.split(';').next())
                .unwrap_or("image/png");
            let ext = if mime.contains("jpeg") || mime.contains("jpg") {
                "jpg"
            } else {
                "png"
            };
            return Ok(GeneratedMediaResult {
                data_base64: b64.to_string(),
                mime_type: mime.to_string(),
                extension: ext.to_string(),
            });
        }
        return Err(AppError::Provider(
            "OpenRouter devolvió un formato de imagen no compatible.".to_string(),
        ));
    }

    if request.kind == "pollinations" {
        let (w, h) = match aspect {
            "9:16" => (768u32, 1344u32),
            "16:9" => (1344u32, 768u32),
            _ => (1024u32, 1024u32),
        };
        let mut url = reqwest::Url::parse(&format!("{base}/prompt"))
            .map_err(|_| AppError::InvalidRequest("La URL base de Pollinations no es válida.".to_string()))?;
        url.path_segments_mut()
            .map_err(|_| AppError::InvalidRequest("La URL de Pollinations no admite esta ruta.".to_string()))?
            .push(&request.prompt);
        let seed = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| (d.as_millis() % 999_999) as u64)
            .unwrap_or(42);
        url.query_pairs_mut()
            .append_pair("model", &request.model_id)
            .append_pair("width", &w.to_string())
            .append_pair("height", &h.to_string())
            .append_pair("nologo", "true")
            .append_pair("seed", &seed.to_string());
        let mut builder = client.get(url);
        if !api_key.is_empty() {
            builder = builder.bearer_auth(api_key);
        }
        let response = send_request(builder, Some(Duration::from_secs(90)), "Pollinations").await?;
        let status = response.status();
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("image/jpeg")
            .to_string();
        if !status.is_success() {
            let err_text = response.text().await.unwrap_or_default();
            let err_val = serde_json::from_str::<Value>(&err_text).unwrap_or(Value::String(err_text));
            return Err(AppError::Provider(provider_error(status, &err_val)));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|_| AppError::Provider("No se pudieron leer los bytes de imagen de Pollinations.".to_string()))?;
        if bytes.is_empty() {
            return Err(AppError::Provider("Pollinations devolvió una imagen vacía.".to_string()));
        }
        let mime = content_type.split(';').next().unwrap_or("image/jpeg").trim();
        let ext = if mime.contains("png") { "png" } else { "jpg" };
        return Ok(GeneratedMediaResult {
            data_base64: BASE64.encode(&bytes),
            mime_type: mime.to_string(),
            extension: ext.to_string(),
        });
    }

    if request.kind == "huggingface" {
        if api_key.is_empty() {
            return Err(AppError::MissingKey);
        }
        let (w, h) = match aspect {
            "9:16" => (768u32, 1344u32),
            "16:9" => (1344u32, 768u32),
            _ => (1024u32, 1024u32),
        };
        let endpoint = format!("{base}/{}", request.model_id.trim_start_matches('/'));
        let payload = json!({
            "inputs": request.prompt,
            "parameters": { "width": w, "height": h }
        });
        let response = send_request(
            client
                .post(endpoint)
                .bearer_auth(api_key)
                .header("Accept", "image/png")
                .json(&payload),
            Some(Duration::from_secs(120)),
            "Hugging Face",
        )
        .await?;
        let status = response.status();
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("image/png")
            .to_string();
        if !status.is_success() {
            let err_text = response.text().await.unwrap_or_default();
            let err_val = serde_json::from_str::<Value>(&err_text).unwrap_or(Value::String(err_text));
            return Err(AppError::Provider(provider_error(status, &err_val)));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|_| AppError::Provider("No se pudo leer la imagen de Hugging Face.".to_string()))?;
        if bytes.is_empty() {
            return Err(AppError::Provider("Hugging Face devolvió una imagen vacía.".to_string()));
        }
        let mime = content_type.split(';').next().unwrap_or("image/png").trim();
        let ext = if mime.contains("jpeg") || mime.contains("jpg") { "jpg" } else { "png" };
        return Ok(GeneratedMediaResult {
            data_base64: BASE64.encode(&bytes),
            mime_type: mime.to_string(),
            extension: ext.to_string(),
        });
    }

    if request.kind == "cloudflare" {
        if api_key.is_empty() {
            return Err(AppError::MissingKey);
        }
        if base.contains("TU_ACCOUNT_ID") {
            return Err(AppError::InvalidRequest(
                "Reemplaza TU_ACCOUNT_ID en la URL base por tu Account ID de Cloudflare (o usa la URL de tu Worker).".to_string(),
            ));
        }
        let (w, h) = match aspect {
            "9:16" => (768u32, 1344u32),
            "16:9" => (1344u32, 768u32),
            _ => (1024u32, 1024u32),
        };
        let is_flux = request.model_id.to_ascii_lowercase().contains("flux");
        let endpoint = if base.ends_with("/ai/run") {
            format!("{base}/{}", request.model_id.trim_start_matches('/'))
        } else {
            base.clone()
        };
        let payload = if is_flux {
            json!({ "prompt": request.prompt, "num_steps": 4 })
        } else {
            json!({ "prompt": request.prompt, "width": w, "height": h })
        };
        let response = send_request(
            client.post(endpoint).bearer_auth(api_key).json(&payload),
            Some(Duration::from_secs(90)),
            "Cloudflare Workers AI",
        )
        .await?;
        let status = response.status();
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string();
        if !status.is_success() {
            let err_text = response.text().await.unwrap_or_default();
            let err_val = serde_json::from_str::<Value>(&err_text).unwrap_or(Value::String(err_text));
            return Err(AppError::Provider(provider_error(status, &err_val)));
        }
        if content_type.contains("application/json") {
            let body = response
                .json::<Value>()
                .await
                .map_err(|_| AppError::Provider("Respuesta JSON inválida de Cloudflare Workers AI.".to_string()))?;
            if let Some(b64) = body
                .pointer("/result/image")
                .or_else(|| body.get("image"))
                .and_then(Value::as_str)
            {
                return Ok(GeneratedMediaResult {
                    data_base64: b64.to_string(),
                    mime_type: "image/jpeg".to_string(),
                    extension: "jpg".to_string(),
                });
            }
            return Err(AppError::Provider(
                "Cloudflare Workers AI no devolvió una imagen en el campo result.image.".to_string(),
            ));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|_| AppError::Provider("No se pudo leer la imagen de Cloudflare Workers AI.".to_string()))?;
        let mime = if content_type.is_empty() { "image/png" } else { content_type.split(';').next().unwrap_or("image/png").trim() };
        let ext = if mime.contains("jpeg") || mime.contains("jpg") { "jpg" } else { "png" };
        return Ok(GeneratedMediaResult {
            data_base64: BASE64.encode(&bytes),
            mime_type: mime.to_string(),
            extension: ext.to_string(),
        });
    }

    Err(AppError::InvalidRequest(
        "Este proveedor no admite generación de imágenes.".to_string(),
    ))
}

/// Generates Gemini TTS audio natively from Rust.
pub async fn generate_gemini_tts(
    client: &Client,
    request: &GeminiTtsRequest,
    api_key: &str,
) -> Result<GeneratedMediaResult, AppError> {
    if request.text.trim().is_empty() || request.text.chars().count() > 10_000 {
        return Err(AppError::InvalidRequest(
            "Escribe un texto de hasta 10 000 caracteres para narración.".to_string(),
        ));
    }
    if api_key.is_empty() {
        return Err(AppError::MissingKey);
    }
    let base = checked_url(&request.base_url)?;
    let voice_name = request.voice_name.as_deref().unwrap_or("Kore");
    let mut url = reqwest::Url::parse(&format!("{base}/models"))
        .map_err(|_| AppError::InvalidRequest("La URL base no es válida.".to_string()))?;
    url.path_segments_mut()
        .map_err(|_| {
            AppError::InvalidRequest("La URL del proveedor no admite esta ruta.".to_string())
        })?
        .push(&format!("{}:generateContent", request.model_id));

    let payload = json!({
        "contents": [{ "parts": [{ "text": request.text }] }],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": { "voiceName": voice_name }
                }
            }
        }
    });

    let response = send_request(
        client.post(url).header("x-goog-api-key", api_key).json(&payload),
        Some(Duration::from_secs(90)),
        "Google Gemini TTS",
    )
    .await?;
    let body = read_json(response, "Google Gemini TTS").await?;
    let inline = body
        .pointer("/candidates/0/content/parts")
        .and_then(Value::as_array)
        .and_then(|parts| {
            parts
                .iter()
                .find_map(|p| p.get("inlineData").filter(|d| d.get("data").and_then(Value::as_str).is_some()))
        })
        .ok_or_else(|| {
            AppError::Provider("Gemini TTS no devolvió datos de audio en la respuesta.".to_string())
        })?;

    let data = inline
        .get("data")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let mime = inline
        .get("mimeType")
        .and_then(Value::as_str)
        .unwrap_or("audio/L16;rate=24000");

    let lower_mime = mime.to_ascii_lowercase();
    if lower_mime.starts_with("audio/l16") || lower_mime.starts_with("audio/pcm") {
        let raw_b64 = data.split_once(',').map(|(_, b)| b).unwrap_or(data);
        let pcm = BASE64
            .decode(raw_b64)
            .map_err(|_| AppError::Provider("No se pudo decodificar el audio PCM de Gemini TTS.".to_string()))?;
        let sample_rate = sample_rate_from_mime(mime);
        let wav = pcm16_to_wav(&pcm, sample_rate, 1);
        return Ok(GeneratedMediaResult {
            data_base64: BASE64.encode(&wav),
            mime_type: "audio/wav".to_string(),
            extension: "wav".to_string(),
        });
    }

    let ext = if lower_mime.contains("mpeg") || lower_mime.contains("mp3") {
        "mp3"
    } else {
        "wav"
    };

    Ok(GeneratedMediaResult {
        data_base64: data.to_string(),
        mime_type: mime.to_string(),
        extension: ext.to_string(),
    })
}

/// Extracts `rate=<Hz>` from a MIME type such as `audio/L16;rate=24000` (defaults to 24000 Hz).
pub fn sample_rate_from_mime(mime: &str) -> u32 {
    mime.split(';')
        .find_map(|p| p.trim().strip_prefix("rate=")?.parse().ok())
        .unwrap_or(24_000)
}

/// Wraps raw 16-bit little-endian PCM bytes in a standard 44-byte RIFF/WAVE header.
pub fn pcm16_to_wav(pcm: &[u8], sample_rate: u32, channels: u16) -> Vec<u8> {
    let byte_rate = sample_rate.saturating_mul(channels as u32).saturating_mul(2);
    let block_align = channels.saturating_mul(2);
    let data_len = pcm.len() as u32;
    let mut out = Vec::with_capacity(44 + pcm.len());
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36u32.saturating_add(data_len)).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&channels.to_le_bytes());
    out.extend_from_slice(&sample_rate.to_le_bytes());
    out.extend_from_slice(&byte_rate.to_le_bytes());
    out.extend_from_slice(&block_align.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    out.extend_from_slice(pcm);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sample_rate_from_mime_parses_rate_or_defaults() {
        assert_eq!(sample_rate_from_mime("audio/L16;rate=24000"), 24_000);
        assert_eq!(sample_rate_from_mime("audio/pcm; codec=pcm; rate=16000"), 16_000);
        assert_eq!(sample_rate_from_mime("audio/L16"), 24_000);
    }

    #[test]
    fn pcm16_to_wav_produces_valid_44_byte_riff_header() {
        let pcm = vec![0u8; 480];
        let wav = pcm16_to_wav(&pcm, 24_000, 1);
        assert_eq!(wav.len(), 44 + 480);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(&wav[12..16], b"fmt ");
        assert_eq!(&wav[36..40], b"data");
        let riff_size = u32::from_le_bytes(wav[4..8].try_into().unwrap());
        let data_size = u32::from_le_bytes(wav[40..44].try_into().unwrap());
        assert_eq!(riff_size, 36 + 480);
        assert_eq!(data_size, 480);
    }
}
