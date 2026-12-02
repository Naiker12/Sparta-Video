use sparta_media::{MediaProbeResult, SilenceRegion};
use std::path::PathBuf;
use tauri::ipc::Response;

#[tauri::command]
pub async fn probe_media(path: String) -> Result<MediaProbeResult, String> {
    let target = PathBuf::from(path);
    tokio::task::spawn_blocking(move || sparta_media::probe_media(&target))
        .await
        .map_err(|_| "Error interno al analizar el archivo de medios.".to_string())?
        .map_err(String::from)
}

/// Returns normalized 0..=255 waveform peaks as raw binary IPC bytes (Uint8Array in JS),
/// avoiding JSON serialization overhead.
#[tauri::command]
pub async fn waveform_peaks(path: String, bars: Option<usize>) -> Result<Response, String> {
    let target = PathBuf::from(path);
    let bars = bars.unwrap_or(92);
    let bytes = tokio::task::spawn_blocking(move || sparta_media::waveform_peaks(&target, bars))
        .await
        .map_err(|_| "Error interno al calcular la forma de onda.".to_string())?
        .map_err(String::from)?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn detect_silence(
    path: String,
    threshold_db: Option<f32>,
    min_duration_secs: Option<f64>,
) -> Result<Vec<SilenceRegion>, String> {
    let target = PathBuf::from(path);
    let threshold = threshold_db.unwrap_or(-38.0);
    let min_dur = min_duration_secs.unwrap_or(0.6);
    tokio::task::spawn_blocking(move || sparta_media::detect_silence(&target, threshold, min_dur))
        .await
        .map_err(|_| "Error interno al detectar silencios.".to_string())?
        .map_err(String::from)
}

#[tauri::command]
pub async fn make_filmstrip(
    path: String,
    frames: Option<u32>,
    thumb_width: Option<u32>,
) -> Result<Response, String> {
    let target = PathBuf::from(path);
    let frames = frames.unwrap_or(8);
    let thumb_width = thumb_width.unwrap_or(160);
    let jpeg =
        tokio::task::spawn_blocking(move || sparta_media::make_filmstrip(&target, frames, thumb_width))
            .await
            .map_err(|_| "Error interno al generar miniaturas.".to_string())?
            .map_err(String::from)?;
    Ok(Response::new(jpeg))
}

#[tauri::command]
pub async fn detect_scenes(path: String, threshold: Option<f32>) -> Result<Vec<f64>, String> {
    let target = PathBuf::from(path);
    let threshold = threshold.unwrap_or(0.35);
    tokio::task::spawn_blocking(move || sparta_media::detect_scenes(&target, threshold))
        .await
        .map_err(|_| "Error interno al detectar cambios de escena.".to_string())?
        .map_err(String::from)
}
