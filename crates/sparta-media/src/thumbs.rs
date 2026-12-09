use crate::cache::{cache_key_for_file, thumbs_cache_dir};
use image::codecs::jpeg::JpegEncoder;
use serde::Serialize;
use sparta_core::AppError;
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tokio::sync::Semaphore;

const THUMB_MAX_DIM: u32 = 256;
const THUMB_JPEG_QUALITY: u8 = 82;

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ThumbResult {
    pub thumb_path: String,
    pub width: u32,
    pub height: u32,
}

/// Generates and caches 256px JPEG thumbnails on disk with bounded concurrency
/// so generating batches of scene images never causes RAM spikes.
#[derive(Clone)]
pub struct ThumbService {
    limit: Arc<Semaphore>,
    cache_dir: PathBuf,
}

impl ThumbService {
    pub fn new(cache_dir: PathBuf, max_concurrent: usize) -> Self {
        Self {
            limit: Arc::new(Semaphore::new(max_concurrent.max(1))),
            cache_dir,
        }
    }

    pub fn default_cache() -> Self {
        Self::new(thumbs_cache_dir(), 2)
    }

    fn sanitize_hash(hash: &str) -> String {
        let clean: String = hash
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .take(64)
            .collect();
        if clean.is_empty() {
            "thumb".to_string()
        } else {
            clean
        }
    }

    /// Ensures a 256px JPEG thumbnail exists on disk for `src` and returns its path and dimensions.
    pub async fn ensure(&self, src: &Path, hash: Option<&str>) -> Result<ThumbResult, AppError> {
        let resolved_hash = match hash.filter(|h| !h.trim().is_empty()) {
            Some(h) => Self::sanitize_hash(h),
            None => cache_key_for_file(src, "thumb256")
                .map(|k| k.strip_suffix(".bin").unwrap_or(&k).to_string())
                .ok_or_else(|| AppError::Io("No se encontró el archivo de imagen de origen.".into()))?,
        };

        let out = self.cache_dir.join(format!("{resolved_hash}_{THUMB_MAX_DIM}.jpg"));
        if out.exists() {
            let out_c = out.clone();
            let (width, height) = tokio::task::spawn_blocking(move || {
                image::image_dimensions(&out_c).unwrap_or((THUMB_MAX_DIM, THUMB_MAX_DIM))
            })
            .await
            .map_err(|_| AppError::Io("Error interno leyendo dimensiones de miniatura.".into()))?;
            return Ok(ThumbResult {
                thumb_path: out.to_string_lossy().into_owned(),
                width,
                height,
            });
        }

        let _permit = self
            .limit
            .acquire()
            .await
            .map_err(|_| AppError::Io("No se pudo adquirir permiso para generar miniatura.".into()))?;

        // Re-check cache after acquiring semaphore in case a sibling task just wrote it.
        if out.exists() {
            let out_c = out.clone();
            let (width, height) = tokio::task::spawn_blocking(move || {
                image::image_dimensions(&out_c).unwrap_or((THUMB_MAX_DIM, THUMB_MAX_DIM))
            })
            .await
            .map_err(|_| AppError::Io("Error interno leyendo dimensiones de miniatura.".into()))?;
            return Ok(ThumbResult {
                thumb_path: out.to_string_lossy().into_owned(),
                width,
                height,
            });
        }

        let src_owned = src.to_owned();
        let cache_dir = self.cache_dir.clone();
        let out_c = out.clone();

        let (width, height) = tokio::task::spawn_blocking(move || -> Result<(u32, u32), AppError> {
            fs::create_dir_all(&cache_dir)
                .map_err(|e| AppError::Io(format!("No se pudo crear caché de miniaturas: {e}")))?;

            let img = image::open(&src_owned)
                .map_err(|e| AppError::Io(format!("No se pudo decodificar la imagen: {e}")))?;
            let thumb = img.thumbnail(THUMB_MAX_DIM, THUMB_MAX_DIM);
            let rgb = thumb.to_rgb8();
            let (w, h) = (rgb.width(), rgb.height());

            let tmp = out_c.with_extension(format!("{}.tmp", std::process::id()));
            {
                let file = File::create(&tmp)
                    .map_err(|e| AppError::Io(format!("No se pudo escribir miniatura: {e}")))?;
                let mut writer = BufWriter::new(file);
                let mut encoder = JpegEncoder::new_with_quality(&mut writer, THUMB_JPEG_QUALITY);
                encoder
                    .encode_image(&rgb)
                    .map_err(|e| AppError::Io(format!("No se pudo codificar JPEG: {e}")))?;
            }
            fs::rename(&tmp, &out_c).or_else(|_| {
                let _ = fs::remove_file(&out_c);
                fs::rename(&tmp, &out_c)
            }).map_err(|e| AppError::Io(format!("No se pudo guardar miniatura en caché: {e}")))?;

            Ok((w, h))
        })
        .await
        .map_err(|_| AppError::Io("Error interno al generar miniatura.".into()))??;

        Ok(ThumbResult {
            thumb_path: out.to_string_lossy().into_owned(),
            width,
            height,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage};

    #[tokio::test]
    async fn generates_256px_jpeg_and_hits_disk_cache() {
        let base = std::env::temp_dir().join(format!("sparta-thumb-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();

        let src = base.join("source.png");
        let img = RgbImage::from_pixel(600, 400, Rgb([40, 120, 220]));
        img.save(&src).unwrap();

        let svc = ThumbService::new(base.join("cache"), 2);
        let first = svc.ensure(&src, Some("scene_01")).await.expect("first thumb");
        assert!(Path::new(&first.thumb_path).exists());
        assert_eq!(first.width, 256);
        assert_eq!(first.height, 171);

        let second = svc.ensure(&src, Some("scene_01")).await.expect("cached thumb");
        assert_eq!(first, second);

        let _ = fs::remove_dir_all(&base);
    }
}
