use serde::Serialize;
use sparta_core::AppError;
use std::fs::File;
use std::path::Path;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SilenceRegion {
    pub start: f64,
    pub end: f64,
    pub duration: f64,
}

fn open_audio_decoder(path: &Path) -> Result<(
    Box<dyn symphonia::core::formats::FormatReader>,
    Box<dyn symphonia::core::codecs::Decoder>,
    u32,
    u32,
    usize,
    Option<u64>,
), AppError> {
    if !path.is_file() {
        return Err(AppError::Media("El archivo de medios no existe en la ruta indicada.".to_string()));
    }
    let file = File::open(path)
        .map_err(|_| AppError::Io("No se pudo abrir el archivo de medios.".to_string()))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(&hint, mss, &FormatOptions::default(), &MetadataOptions::default())
        .map_err(|_| AppError::Media("Formato de audio o contenedor no compatible.".to_string()))?;

    let format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL && t.codec_params.sample_rate.is_some())
        .ok_or_else(|| AppError::Media("No se encontró ninguna pista de audio legible.".to_string()))?;

    let track_id = track.id;
    let sample_rate = track.codec_params.sample_rate.unwrap_or(44_100);
    let channels = track.codec_params.channels.map(|c| c.count()).unwrap_or(1).max(1);
    let total_frames = track.codec_params.n_frames;

    let decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|_| AppError::Media("Códec de audio no compatible.".to_string()))?;

    Ok((format, decoder, track_id, sample_rate, channels, total_frames))
}

/// Decodes audio natively with symphonia and computes `bars` peak amplitudes normalized to `0..=255`.
/// Designed to run inside `tokio::task::spawn_blocking` and returned as binary IPC bytes.
pub fn waveform_peaks(path: &Path, bars: usize) -> Result<Vec<u8>, AppError> {
    let bars = bars.clamp(8, 4096);
    let cache_key = crate::cache::cache_key_for_file(path, &format!("wave_{bars}"));
    if let Some(ref key) = cache_key {
        if let Some(cached) = crate::cache::read_cached(key) {
            if cached.len() == bars {
                return Ok(cached);
            }
        }
    }
    let (mut format, mut decoder, track_id, _sample_rate, _channels, _total_frames) =
        open_audio_decoder(path)?;

    // Downsample into fine buckets during streaming decode so memory stays bounded even on multi-hour files.
    const MAX_WORK_BUCKETS: usize = 16_384;
    let mut bucket_peaks: Vec<f32> = Vec::with_capacity(bars * 2);
    let mut frames_per_bucket: usize = 256;
    let mut cur_frames: usize = 0;
    let mut cur_peak: f32 = 0.0;
    let mut sample_buf: Option<SampleBuffer<f32>> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(err)) if err.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(SymphoniaError::ResetRequired) => break,
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        };

        let spec = *decoded.spec();
        let ch = spec.channels.count().max(1);
        let frames = decoded.frames();
        let buf = sample_buf.get_or_insert_with(|| SampleBuffer::<f32>::new(decoded.capacity() as u64, spec));
        if buf.capacity() < frames * ch {
            *buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
        }
        buf.copy_interleaved_ref(decoded);
        let samples = buf.samples();

        for frame_idx in 0..frames {
            let base = frame_idx * ch;
            for c in 0..ch {
                let v = samples[base + c].abs();
                if v > cur_peak {
                    cur_peak = v;
                }
            }
            cur_frames += 1;
            if cur_frames >= frames_per_bucket {
                bucket_peaks.push(cur_peak);
                cur_frames = 0;
                cur_peak = 0.0;

                if bucket_peaks.len() >= MAX_WORK_BUCKETS {
                    let mut compacted = Vec::with_capacity(bucket_peaks.len() / 2 + 1);
                    for pair in bucket_peaks.chunks(2) {
                        let m = pair.iter().copied().fold(0.0f32, f32::max);
                        compacted.push(m);
                    }
                    bucket_peaks = compacted;
                    frames_per_bucket *= 2;
                }
            }
        }
    }

    if cur_frames > 0 {
        bucket_peaks.push(cur_peak);
    }

    if bucket_peaks.is_empty() {
        return Ok(vec![6; bars]);
    }

    let mut out = Vec::with_capacity(bars);
    let len = bucket_peaks.len();
    for bar in 0..bars {
        let start = (bar * len) / bars;
        let end = (((bar + 1) * len) / bars).max(start + 1).min(len);
        let peak = bucket_peaks[start..end]
            .iter()
            .copied()
            .fold(0.0f32, f32::max)
            .clamp(0.025, 1.0);
        out.push((peak * 255.0).round() as u8);
    }

    if let Some(ref key) = cache_key {
        crate::cache::write_cached(key, &out);
    }
    Ok(out)
}

/// Detects continuous silence regions below `threshold_db` (e.g., `-38.0`) lasting at least `min_duration_secs`.
pub fn detect_silence(
    path: &Path,
    threshold_db: f32,
    min_duration_secs: f64,
) -> Result<Vec<SilenceRegion>, AppError> {
    let min_duration_secs = min_duration_secs.max(0.1);
    let threshold_amp = 10.0f32.powf(threshold_db / 20.0);
    let (mut format, mut decoder, track_id, sample_rate, _channels, _total_frames) =
        open_audio_decoder(path)?;

    let window_frames = ((sample_rate as f64) * 0.05).round().max(1.0) as usize; // 50 ms windows
    let window_secs = window_frames as f64 / sample_rate as f64;
    let mut sum_sq: f64 = 0.0;
    let mut acc_frames: usize = 0;
    let mut window_index: usize = 0;
    let mut silence_start: Option<f64> = None;
    let mut regions: Vec<SilenceRegion> = Vec::new();
    let mut sample_buf: Option<SampleBuffer<f32>> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(err)) if err.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(SymphoniaError::ResetRequired) => break,
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        };

        let spec = *decoded.spec();
        let ch = spec.channels.count().max(1);
        let frames = decoded.frames();
        let buf = sample_buf.get_or_insert_with(|| SampleBuffer::<f32>::new(decoded.capacity() as u64, spec));
        if buf.capacity() < frames * ch {
            *buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
        }
        buf.copy_interleaved_ref(decoded);
        let samples = buf.samples();

        for frame_idx in 0..frames {
            let base = frame_idx * ch;
            let mut mono = 0.0f64;
            for c in 0..ch {
                mono += samples[base + c] as f64;
            }
            mono /= ch as f64;
            sum_sq += mono * mono;
            acc_frames += 1;

            if acc_frames >= window_frames {
                let rms = (sum_sq / acc_frames as f64).sqrt() as f32;
                let t = window_index as f64 * window_secs;
                if rms < threshold_amp {
                    if silence_start.is_none() {
                        silence_start = Some(t);
                    }
                } else if let Some(start) = silence_start.take() {
                    let duration = t - start;
                    if duration >= min_duration_secs {
                        regions.push(SilenceRegion {
                            start: (start * 100.0).round() / 100.0,
                            end: (t * 100.0).round() / 100.0,
                            duration: (duration * 100.0).round() / 100.0,
                        });
                    }
                }
                sum_sq = 0.0;
                acc_frames = 0;
                window_index += 1;
            }
        }
    }

    if let Some(start) = silence_start.take() {
        let end = window_index as f64 * window_secs;
        let duration = end - start;
        if duration >= min_duration_secs {
            regions.push(SilenceRegion {
                start: (start * 100.0).round() / 100.0,
                end: (end * 100.0).round() / 100.0,
                duration: (duration * 100.0).round() / 100.0,
            });
        }
    }

    Ok(regions)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn write_test_wav(path: &Path, sample_rate: u32, samples: &[i16]) {
        let data_bytes = (samples.len() * 2) as u32;
        let mut f = File::create(path).unwrap();
        f.write_all(b"RIFF").unwrap();
        f.write_all(&(36 + data_bytes).to_le_bytes()).unwrap();
        f.write_all(b"WAVE").unwrap();
        f.write_all(b"fmt ").unwrap();
        f.write_all(&16u32.to_le_bytes()).unwrap();
        f.write_all(&1u16.to_le_bytes()).unwrap(); // PCM
        f.write_all(&1u16.to_le_bytes()).unwrap(); // mono
        f.write_all(&sample_rate.to_le_bytes()).unwrap();
        f.write_all(&(sample_rate * 2).to_le_bytes()).unwrap();
        f.write_all(&2u16.to_le_bytes()).unwrap();
        f.write_all(&16u16.to_le_bytes()).unwrap();
        f.write_all(b"data").unwrap();
        f.write_all(&data_bytes.to_le_bytes()).unwrap();
        for &s in samples {
            f.write_all(&s.to_le_bytes()).unwrap();
        }
    }

    #[test]
    fn waveform_and_silence_detection_work_on_real_wav() {
        let sr = 16_000u32;
        let mut samples = Vec::with_capacity((sr * 3) as usize);
        // 0..1s: loud 440 Hz sine
        for i in 0..sr {
            let v = (2.0 * std::f32::consts::PI * 440.0 * i as f32 / sr as f32).sin();
            samples.push((v * 20_000.0) as i16);
        }
        // 1..2s: silence
        samples.extend(std::iter::repeat(0i16).take(sr as usize));
        // 2..3s: loud 440 Hz sine
        for i in 0..sr {
            let v = (2.0 * std::f32::consts::PI * 440.0 * i as f32 / sr as f32).sin();
            samples.push((v * 20_000.0) as i16);
        }

        let tmp = std::env::temp_dir().join("sparta_media_test_tone_silence.wav");
        write_test_wav(&tmp, sr, &samples);

        let peaks = waveform_peaks(&tmp, 30).unwrap();
        assert_eq!(peaks.len(), 30);
        // Outer sections loud, middle silent
        assert!(peaks[2] > 100, "expected loud start peak, got {}", peaks[2]);
        assert!(peaks[15] < 20, "expected silent middle peak, got {}", peaks[15]);
        assert!(peaks[27] > 100, "expected loud end peak, got {}", peaks[27]);

        let silences = detect_silence(&tmp, -36.0, 0.5).unwrap();
        assert_eq!(silences.len(), 1);
        assert!(silences[0].start >= 0.9 && silences[0].start <= 1.15);
        assert!(silences[0].duration >= 0.85 && silences[0].duration <= 1.15);

        let _ = std::fs::remove_file(&tmp);
    }
}
