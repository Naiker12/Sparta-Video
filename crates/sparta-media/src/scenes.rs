use sparta_core::AppError;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Extracts a horizontal JPEG filmstrip sprite sheet using `ffmpeg` (fixed safe arguments).
/// Returns raw JPEG bytes suitable for binary IPC (`tauri::ipc::Response`).
pub fn make_filmstrip(path: &Path, frames: u32, thumb_width: u32) -> Result<Vec<u8>, AppError> {
    if !path.is_file() {
        return Err(AppError::Media("El archivo de video no existe.".to_string()));
    }
    let frames = frames.clamp(2, 24);
    let thumb_width = thumb_width.clamp(64, 320);
    let cache_key = crate::cache::cache_key_for_file(path, &format!("film_{frames}x{thumb_width}"));
    if let Some(ref key) = cache_key {
        if let Some(cached) = crate::cache::read_cached(key) {
            return Ok(cached);
        }
    }
    let filter = format!("fps=1/2,scale={thumb_width}:-1,tile={frames}x1");

    let output = Command::new("ffmpeg")
        .args(["-v", "error", "-i"])
        .arg(path)
        .args([
            "-frames:v",
            "1",
            "-vf",
            &filter,
            "-f",
            "image2pipe",
            "-vcodec",
            "mjpeg",
            "-",
        ])
        .output()
        .map_err(|_| {
            AppError::Media(
                "ffmpeg no está disponible en el sistema para generar miniaturas nativas.".to_string(),
            )
        })?;

    if !output.status.success() || output.stdout.is_empty() {
        return Err(AppError::Media(
            "No se pudo generar el filmstrip nativo para este archivo.".to_string(),
        ));
    }
    if let Some(ref key) = cache_key {
        crate::cache::write_cached(key, &output.stdout);
    }
    Ok(output.stdout)
}

/// Detects scene-change timestamps (in seconds) using `ffmpeg`'s scene filter.
pub fn detect_scenes(path: &Path, threshold: f32) -> Result<Vec<f64>, AppError> {
    if !path.is_file() {
        return Err(AppError::Media("El archivo de video no existe.".to_string()));
    }
    let threshold = threshold.clamp(0.1, 0.9);
    let filter = format!("select='gt(scene,{threshold:.2})',showinfo");

    let output = Command::new("ffmpeg")
        .args(["-v", "info", "-i"])
        .arg(path)
        .args(["-vf", &filter, "-f", "null", "-"])
        .output()
        .map_err(|_| {
            AppError::Media(
                "ffmpeg no está disponible en el sistema para detectar escenas.".to_string(),
            )
        })?;

    let stderr = String::from_utf8_lossy(&output.stderr);
    let mut times = Vec::new();
    for line in stderr.lines() {
        if let Some(pos) = line.find("pts_time:") {
            let rest = &line[pos + 9..];
            let token = rest.split_whitespace().next().unwrap_or("");
            if let Ok(sec) = token.parse::<f64>() {
                if sec.is_finite() && sec >= 0.0 {
                    times.push((sec * 100.0).round() / 100.0);
                }
            }
        }
    }
    Ok(times)
}

/// Generates (or returns cached) a lightweight H.264/AAC editing proxy capped at `max_height` pixels.
/// Preserves vertical/horizontal aspect ratio and avoids upscaling smaller sources.
pub fn make_proxy(path: &Path, max_height: u32) -> Result<PathBuf, AppError> {
    if !path.is_file() {
        return Err(AppError::Media("El archivo de video no existe.".to_string()));
    }
    let max_height = max_height.clamp(240, 1080);
    let target = crate::cache::proxy_cache_path(path, max_height).ok_or_else(|| {
        AppError::Media("No se pudo calcular la ruta de caché para el proxy.".to_string())
    })?;

    if fs::metadata(&target).map(|m| m.len() > 0).unwrap_or(false) {
        return Ok(target);
    }

    let tmp_path = target.with_extension(format!("{}.part.mp4", std::process::id()));
    let scale_filter = format!("scale=-2:'min(ih,{max_height})'");

    let output = Command::new("ffmpeg")
        .args(["-y", "-v", "error", "-i"])
        .arg(path)
        .args([
            "-vf",
            &scale_filter,
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "28",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "96k",
            "-movflags",
            "+faststart",
        ])
        .arg(&tmp_path)
        .output()
        .map_err(|_| {
            AppError::Media(
                "ffmpeg no está disponible en el sistema para generar proxies de edición."
                    .to_string(),
            )
        })?;

    if !output.status.success()
        || !fs::metadata(&tmp_path).map(|m| m.len() > 0).unwrap_or(false)
    {
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::Media(
            "No se pudo generar el proxy de edición para este archivo.".to_string(),
        ));
    }

    let _ = fs::rename(&tmp_path, &target).or_else(|_| {
        let _ = fs::remove_file(&target);
        fs::rename(&tmp_path, &target)
    });
    let _ = fs::remove_file(&tmp_path);

    Ok(target)
}
