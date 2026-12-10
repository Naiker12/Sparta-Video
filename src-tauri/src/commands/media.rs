use crate::state::AppState;
use sparta_media::cache::{CacheStats, DEFAULT_MAX_CACHE_BYTES};
use sparta_media::{MediaProbeResult, SilenceRegion, ThumbResult};
use std::path::PathBuf;
use tauri::ipc::Response;
use tauri::State;

#[tauri::command]
pub async fn check_media_paths_exist(paths: Vec<String>) -> Result<Vec<bool>, String> {
    tokio::task::spawn_blocking(move || {
        paths
            .into_iter()
            .map(|p| !p.trim().is_empty() && std::path::Path::new(&p).is_file())
            .collect()
    })
    .await
    .map_err(|_| "No se pudo verificar la existencia de los archivos.".to_string())
}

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

#[tauri::command]
pub async fn make_proxy(
    state: State<'_, AppState>,
    path: String,
    max_height: Option<u32>,
) -> Result<String, String> {
    let _permit = state
        .render_jobs
        .acquire()
        .await
        .map_err(|_| "Cola de renderizado/proxy cerrada.".to_string())?;
    let target = PathBuf::from(path);
    let max_height = max_height.unwrap_or(540);
    let proxy_path = tokio::task::spawn_blocking(move || sparta_media::make_proxy(&target, max_height))
        .await
        .map_err(|_| "Error interno al generar el proxy de edición.".to_string())?
        .map_err(String::from)?;
    Ok(proxy_path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn ensure_thumbnail(
    state: State<'_, AppState>,
    src_path: String,
    hash: Option<String>,
) -> Result<ThumbResult, String> {
    let target = PathBuf::from(src_path);
    state
        .thumbs
        .ensure(&target, hash.as_deref())
        .await
        .map_err(String::from)
}

#[tauri::command]
pub async fn get_media_cache_stats() -> Result<CacheStats, String> {
    tokio::task::spawn_blocking(|| sparta_media::cache::cache_stats(DEFAULT_MAX_CACHE_BYTES))
        .await
        .map_err(|_| "Error interno al leer el tamaño de la caché.".to_string())
}

#[tauri::command]
pub async fn prune_media_cache(max_bytes: Option<u64>) -> Result<CacheStats, String> {
    let limit = max_bytes.unwrap_or(DEFAULT_MAX_CACHE_BYTES);
    tokio::task::spawn_blocking(move || sparta_media::cache::prune_cache_lru(limit))
        .await
        .map_err(|_| "Error interno al podar la caché LRU.".to_string())
}

#[tauri::command]
pub async fn clear_media_cache() -> Result<CacheStats, String> {
    tokio::task::spawn_blocking(|| sparta_media::cache::clear_cache(DEFAULT_MAX_CACHE_BYTES))
        .await
        .map_err(|_| "Error interno al limpiar la caché.".to_string())
}
