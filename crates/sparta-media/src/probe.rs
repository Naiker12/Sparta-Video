use serde::Serialize;
use serde_json::Value;
use sparta_core::AppError;
use std::fs::File;
use std::path::Path;
use std::process::Command;
use symphonia::core::codecs::CODEC_TYPE_NULL;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaProbeResult {
    pub duration_secs: Option<f64>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fps: Option<f64>,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub rotation: i32,
    pub file_size_bytes: u64,
}

fn parse_fraction(raw: &str) -> Option<f64> {
    let (num, den) = raw.split_once('/')?;
    let n: f64 = num.parse().ok()?;
    let d: f64 = den.parse().ok()?;
    if d > 0.0 && n > 0.0 {
        Some((n / d * 100.0).round() / 100.0)
    } else {
        None
    }
}

fn probe_with_ffprobe(path: &Path, file_size_bytes: u64) -> Option<MediaProbeResult> {
    let output = Command::new("ffprobe")
        .args([
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            "--",
        ])
        .arg(path)
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let body: Value = serde_json::from_slice(&output.stdout).ok()?;
    let duration_secs = body
        .pointer("/format/duration")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|d| d.is_finite() && *d > 0.0);

    let streams = body.get("streams").and_then(Value::as_array)?;
    let video = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(Value::as_str) == Some("video"));
    let audio = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(Value::as_str) == Some("audio"));

    let rotation = video
        .and_then(|v| {
            v.pointer("/tags/rotate")
                .and_then(Value::as_str)
                .and_then(|r| r.parse::<i32>().ok())
                .or_else(|| {
                    v.get("side_data_list")
                        .and_then(Value::as_array)
                        .and_then(|arr| {
                            arr.iter()
                                .find_map(|item| item.get("rotation").and_then(Value::as_i64))
                                .map(|r| r as i32)
                        })
                })
        })
        .unwrap_or(0);

    let raw_width = video.and_then(|v| v.get("width").and_then(Value::as_u64)).map(|v| v as u32);
    let raw_height = video.and_then(|v| v.get("height").and_then(Value::as_u64)).map(|v| v as u32);
    let (width, height) = if rotation.abs() % 180 == 90 {
        (raw_height, raw_width)
    } else {
        (raw_width, raw_height)
    };

    let fps = video
        .and_then(|v| v.get("avg_frame_rate").or_else(|| v.get("r_frame_rate")))
        .and_then(Value::as_str)
        .and_then(parse_fraction);

    Some(MediaProbeResult {
        duration_secs,
        width,
        height,
        fps,
        video_codec: video
            .and_then(|v| v.get("codec_name").and_then(Value::as_str))
            .map(str::to_string),
        audio_codec: audio
            .and_then(|a| a.get("codec_name").and_then(Value::as_str))
            .map(str::to_string),
        rotation,
        file_size_bytes,
    })
}

fn probe_with_symphonia(path: &Path, file_size_bytes: u64) -> Result<MediaProbeResult, AppError> {
    let file = File::open(path)
        .map_err(|_| AppError::Io("No se pudo abrir el archivo de medios.".to_string()))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }
    let probed = symphonia::default::get_probe()
        .format(&hint, mss, &FormatOptions::default(), &MetadataOptions::default())
        .map_err(|_| AppError::Media("No se pudieron leer metadatos del archivo.".to_string()))?;

    let duration_secs = probed
        .format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .and_then(|t| {
            let frames = t.codec_params.n_frames?;
            let rate = t.codec_params.sample_rate?;
            if rate > 0 {
                Some((frames as f64 / rate as f64 * 100.0).round() / 100.0)
            } else {
                None
            }
        });

    Ok(MediaProbeResult {
        duration_secs,
        width: None,
        height: None,
        fps: None,
        video_codec: None,
        audio_codec: Some("audio".to_string()),
        rotation: 0,
        file_size_bytes,
    })
}

/// Probes a local media file using `ffprobe` when available (handling vertical rotation metadata),
/// falling back to pure-Rust `symphonia` for audio containers.
pub fn probe_media(path: &Path) -> Result<MediaProbeResult, AppError> {
    let meta = std::fs::metadata(path)
        .map_err(|_| AppError::Media("El archivo de medios no existe o no es accesible.".to_string()))?;
    let file_size_bytes = meta.len();
    if let Some(ffprobe_result) = probe_with_ffprobe(path, file_size_bytes) {
        return Ok(ffprobe_result);
    }
    probe_with_symphonia(path, file_size_bytes)
}
