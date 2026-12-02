use sparta_core::AppError;
use std::path::Path;
use std::process::Command;

/// Extracts a horizontal JPEG filmstrip sprite sheet using `ffmpeg` (fixed safe arguments).
/// Returns raw JPEG bytes suitable for binary IPC (`tauri::ipc::Response`).
pub fn make_filmstrip(path: &Path, frames: u32, thumb_width: u32) -> Result<Vec<u8>, AppError> {
    if !path.is_file() {
        return Err(AppError::Media("El archivo de video no existe.".to_string()));
    }
    let frames = frames.clamp(2, 24);
    let thumb_width = thumb_width.clamp(64, 320);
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
