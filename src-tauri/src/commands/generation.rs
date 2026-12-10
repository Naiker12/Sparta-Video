use crate::secrets::{api_key_for, required_api_key};
use crate::state::AppState;
use base64::Engine;
use serde::Serialize;
use sparta_ai::{VideoProgressEvent, VideoProgressSink};
use sparta_core::{
    AudioGenerationRequest, DiskVideoAssetResult, ElevenLabsVoice, GeminiTtsRequest,
    GeneratedMediaResult, ImageGenerationRequest, ReferenceImage, VideoGenerationRequest,
};
use std::fs;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::ipc::Channel;
use tauri::State;
use tokio_util::sync::CancellationToken;

struct VideoChannelSink(Channel<VideoProgressEvent>);

impl VideoProgressSink for VideoChannelSink {
    fn emit(&self, event: VideoProgressEvent) {
        let _ = self.0.send(event);
    }
}

static ASSET_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskImageAssetResult {
    pub asset_id: String,
    pub full_path: String,
    pub thumb_path: String,
    pub width: u32,
    pub height: u32,
    pub mime_type: String,
    pub size_bytes: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskAudioAssetResult {
    pub asset_id: String,
    pub audio_path: String,
    pub duration_ms: u64,
    pub peaks: Vec<f32>,
    pub mime_type: String,
    pub size_bytes: u64,
}

#[derive(Clone, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsAssetRequest {
    pub provider_kind: String,
    pub profile_id: String,
    pub base_url: String,
    pub model_id: String,
    pub text: String,
    pub voice_name: Option<String>,
    pub voice_id: Option<String>,
}

#[tauri::command]
pub async fn list_elevenlabs_voices(
    state: State<'_, AppState>,
    profile_id: String,
    base_url: String,
) -> Result<Vec<ElevenLabsVoice>, String> {
    let key = required_api_key(&profile_id).map_err(String::from)?;
    sparta_ai::list_elevenlabs_voices(&state.http, &base_url, &key)
        .await
        .map_err(String::from)
}

#[tauri::command]
pub async fn generate_elevenlabs_audio(
    state: State<'_, AppState>,
    request: AudioGenerationRequest,
) -> Result<String, String> {
    let key = required_api_key(&request.profile_id).map_err(String::from)?;
    sparta_ai::generate_elevenlabs_audio(&state.http, &request, &key)
        .await
        .map_err(String::from)
}

#[tauri::command]
pub async fn generate_ai_image(
    state: State<'_, AppState>,
    request: ImageGenerationRequest,
) -> Result<GeneratedMediaResult, String> {
    let key = api_key_for(&request.profile_id, None).map_err(String::from)?;
    let _permit = state
        .image_jobs
        .acquire()
        .await
        .map_err(|_| "Cola de generación de imágenes cerrada.".to_string())?;
    sparta_ai::generate_image(&state.http, &request, &key)
        .await
        .map_err(String::from)
}

#[tauri::command]
pub async fn generate_ai_image_asset(
    state: State<'_, AppState>,
    mut request: ImageGenerationRequest,
    scene_id: Option<String>,
    reference_image_paths: Option<Vec<String>>,
) -> Result<DiskImageAssetResult, String> {
    let key = api_key_for(&request.profile_id, None).map_err(String::from)?;
    if let Some(paths) = reference_image_paths {
        for path_str in paths.into_iter().take(2) {
            let p = std::path::PathBuf::from(&path_str);
            if let Ok(meta) = fs::metadata(&p) {
                if meta.len() > 0 && meta.len() <= 10 * 1024 * 1024 {
                    if let Ok(raw) = fs::read(&p) {
                        let mime = match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
                            "jpg" | "jpeg" => "image/jpeg",
                            "webp" => "image/webp",
                            _ => "image/png",
                        };
                        request.reference_images.push(ReferenceImage {
                            mime_type: mime.to_string(),
                            data_base64: base64::engine::general_purpose::STANDARD.encode(&raw),
                        });
                    }
                }
            }
        }
    }
    let _permit = state
        .image_jobs
        .acquire()
        .await
        .map_err(|_| "Cola de generación de imágenes cerrada.".to_string())?;
    let generated = sparta_ai::generate_image(&state.http, &request, &key)
        .await
        .map_err(String::from)?;

    let raw_b64 = generated
        .data_base64
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(&generated.data_base64);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(raw_b64)
        .map_err(|_| "No se pudo decodificar la imagen generada.".to_string())?;
    let size_bytes = bytes.len() as u64;

    let seq = ASSET_COUNTER.fetch_add(1, Ordering::Relaxed);
    let safe_scene: String = scene_id
        .unwrap_or_else(|| "scene".to_string())
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(24)
        .collect();
    let asset_id = format!("ai-img-{safe_scene}-{seq}-{}", std::process::id());
    let ext = if generated.extension == "jpg" { "jpg" } else { "png" };

    let dir = sparta_media::cache::generated_assets_dir();
    let full_path = dir.join(format!("{asset_id}.{ext}"));
    let full_path_clone = full_path.clone();

    tokio::task::spawn_blocking(move || -> Result<(), String> {
        fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear carpeta de assets: {e}"))?;
        let tmp = full_path_clone.with_extension("tmp");
        fs::write(&tmp, &bytes).map_err(|e| format!("No se pudo escribir imagen en disco: {e}"))?;
        fs::rename(&tmp, &full_path_clone)
            .or_else(|_| {
                let _ = fs::remove_file(&full_path_clone);
                fs::rename(&tmp, &full_path_clone)
            })
            .map_err(|e| format!("No se pudo guardar imagen en disco: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|_| "Error interno al guardar imagen en disco.".to_string())??;

    let thumb = state
        .thumbs
        .ensure(&full_path, Some(&asset_id))
        .await
        .map_err(String::from)?;

    Ok(DiskImageAssetResult {
        asset_id,
        full_path: full_path.to_string_lossy().into_owned(),
        thumb_path: thumb.thumb_path,
        width: thumb.width,
        height: thumb.height,
        mime_type: generated.mime_type,
        size_bytes,
    })
}

#[tauri::command]
pub async fn generate_gemini_tts(
    state: State<'_, AppState>,
    request: GeminiTtsRequest,
) -> Result<GeneratedMediaResult, String> {
    let key = required_api_key(&request.profile_id).map_err(String::from)?;
    sparta_ai::generate_gemini_tts(&state.http, &request, &key)
        .await
        .map_err(String::from)
}

/// Generates TTS audio directly to disk in `media-cache/assets/` and precomputes
/// normalized waveform peaks in Rust so no base64 audio crosses IPC.
#[tauri::command]
pub async fn generate_tts_asset(
    state: State<'_, AppState>,
    request: TtsAssetRequest,
) -> Result<DiskAudioAssetResult, String> {
    let key = required_api_key(&request.profile_id).map_err(String::from)?;

    let (b64_payload, mime_type, ext) = match request.provider_kind.as_str() {
        "gemini" => {
            let res = sparta_ai::generate_gemini_tts(
                &state.http,
                &GeminiTtsRequest {
                    profile_id: request.profile_id.clone(),
                    base_url: request.base_url.clone(),
                    model_id: request.model_id.clone(),
                    text: request.text.clone(),
                    voice_name: request.voice_name.clone(),
                },
                &key,
            )
            .await
            .map_err(String::from)?;
            (res.data_base64, res.mime_type, res.extension)
        }
        "elevenlabs" => {
            let b64 = sparta_ai::generate_elevenlabs_audio(
                &state.http,
                &AudioGenerationRequest {
                    profile_id: request.profile_id.clone(),
                    base_url: request.base_url.clone(),
                    model_id: request.model_id.clone(),
                    task: "voice".to_string(),
                    text: request.text.clone(),
                    voice_id: request.voice_id.clone(),
                    duration_seconds: None,
                },
                &key,
            )
            .await
            .map_err(String::from)?;
            (b64, "audio/mpeg".to_string(), "mp3".to_string())
        }
        _ => return Err("Proveedor de voz no compatible.".to_string()),
    };

    let raw_b64 = b64_payload
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(&b64_payload);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(raw_b64)
        .map_err(|_| "No se pudo decodificar el audio generado.".to_string())?;
    let size_bytes = bytes.len() as u64;

    let seq = ASSET_COUNTER.fetch_add(1, Ordering::Relaxed);
    let asset_id = format!("ai-voice-{seq}-{}", std::process::id());
    let safe_ext = if ext == "mp3" || ext == "wav" { ext.as_str() } else { "wav" };
    let dir = sparta_media::cache::generated_assets_dir();
    let audio_path = dir.join(format!("{asset_id}.{safe_ext}"));
    let audio_path_c = audio_path.clone();
    let fallback_dur_ms = ((request.text.chars().count() as u64 / 14).max(3)) * 1000;

    let (duration_ms, peaks) = tokio::task::spawn_blocking(move || -> Result<(u64, Vec<f32>), String> {
        fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear carpeta de audio: {e}"))?;
        let tmp = audio_path_c.with_extension("tmp");
        fs::write(&tmp, &bytes).map_err(|e| format!("No se pudo escribir audio en disco: {e}"))?;
        fs::rename(&tmp, &audio_path_c)
            .or_else(|_| {
                let _ = fs::remove_file(&audio_path_c);
                fs::rename(&tmp, &audio_path_c)
            })
            .map_err(|e| format!("No se pudo guardar audio en disco: {e}"))?;

        let peaks: Vec<f32> = sparta_media::waveform_peaks(&audio_path_c, 64)
            .map(|raw| raw.into_iter().map(|b| (b as f32) / 255.0).collect())
            .unwrap_or_default();

        let duration_ms = sparta_media::probe_media(&audio_path_c)
            .ok()
            .and_then(|p| p.duration_secs)
            .filter(|d| d.is_finite() && *d > 0.2)
            .map(|d| (d * 1000.0).round() as u64)
            .unwrap_or(fallback_dur_ms);

        Ok((duration_ms, peaks))
    })
    .await
    .map_err(|_| "Error interno al procesar audio generado.".to_string())??;

    Ok(DiskAudioAssetResult {
        asset_id,
        audio_path: audio_path.to_string_lossy().into_owned(),
        duration_ms,
        peaks,
        mime_type,
        size_bytes,
    })
}

/// Generates an AI video clip (Veo / Fal / Runway / local) directly in Rust
/// using the OS keyring key and streams the MP4/WebM directly to disk.
#[tauri::command]
pub async fn generate_ai_video_asset(
    state: State<'_, AppState>,
    request: VideoGenerationRequest,
    on_event: Channel<VideoProgressEvent>,
) -> Result<DiskVideoAssetResult, String> {
    let api_key = api_key_for(&request.profile_id, None).map_err(String::from)?;
    let seq = ASSET_COUNTER.fetch_add(1, Ordering::Relaxed);
    let asset_id = format!("ai-video-{seq}-{}", std::process::id());
    let cancel_id = request
        .request_id
        .clone()
        .unwrap_or_else(|| asset_id.clone());
    let cancel = CancellationToken::new();
    state.cancels.insert(cancel_id.clone(), cancel.clone());

    let dest_path = sparta_media::cache::generated_assets_dir().join(format!("{asset_id}.mp4"));
    let sink = VideoChannelSink(on_event);
    let result = sparta_ai::generate_video_to_disk(
        &state.http,
        &request,
        &api_key,
        &dest_path,
        &sink,
        &cancel,
    )
    .await;

    state.cancels.remove(&cancel_id);
    let (mime_type, size_bytes) = result.map_err(String::from)?;
    let video_path = dest_path.to_string_lossy().into_owned();
    sink.emit(VideoProgressEvent::Done {
        asset_id: asset_id.clone(),
        video_path: video_path.clone(),
    });

    Ok(DiskVideoAssetResult {
        asset_id,
        video_path,
        mime_type,
        size_bytes,
    })
}
