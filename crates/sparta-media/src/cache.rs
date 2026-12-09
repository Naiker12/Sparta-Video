use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Default maximum disk budget for thumbnails, waveforms, and proxies (2 GB).
pub const DEFAULT_MAX_CACHE_BYTES: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub total_bytes: u64,
    pub file_count: u64,
    pub max_bytes: u64,
    pub cache_dir: String,
}

fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn media_cache_dir() -> PathBuf {
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        return PathBuf::from(local_app_data)
            .join("SpartaVideo")
            .join("media-cache");
    }
    if let Some(xdg_cache) = std::env::var_os("XDG_CACHE_HOME") {
        return PathBuf::from(xdg_cache)
            .join("sparta-video")
            .join("media-cache");
    }
    std::env::temp_dir().join("sparta-video-media-cache")
}

/// Builds a deterministic cache filename from file identity (path, byte length, mtime) and operation tag.
pub fn cache_key_for_file(path: &Path, tag: &str) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    let len = meta.len();
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let input = format!("{}|{}|{}|{}", canonical.to_string_lossy(), len, mtime, tag);
    let hash = fnv1a_64(input.as_bytes());
    let safe_tag: String = tag
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(24)
        .collect();
    Some(format!("{safe_tag}-{hash:016x}.bin"))
}

pub fn read_cached(key: &str) -> Option<Vec<u8>> {
    let file = media_cache_dir().join(key);
    fs::read(file).ok().filter(|bytes| !bytes.is_empty())
}

pub fn write_cached(key: &str, bytes: &[u8]) {
    if bytes.is_empty() {
        return;
    }
    let dir = media_cache_dir();
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let target = dir.join(key);
    let tmp = dir.join(format!("{key}.{}.tmp", std::process::id()));
    if fs::write(&tmp, bytes).is_ok() {
        let _ = fs::rename(&tmp, &target).or_else(|_| {
            let _ = fs::remove_file(&target);
            fs::rename(&tmp, &target)
        });
    }
    let _ = fs::remove_file(&tmp);
}

/// Returns a deterministic `.mp4` proxy path in the media cache directory for a source video.
pub fn proxy_cache_path(path: &Path, max_height: u32) -> Option<PathBuf> {
    let key = cache_key_for_file(path, &format!("proxy_{max_height}p"))?;
    let stem = key.strip_suffix(".bin").unwrap_or(&key);
    let dir = media_cache_dir().join("proxies");
    let _ = fs::create_dir_all(&dir);
    Some(dir.join(format!("{stem}.mp4")))
}

/// Returns the disk directory used for 256px JPEG thumbnails.
pub fn thumbs_cache_dir() -> PathBuf {
    media_cache_dir().join("thumbs")
}

/// Returns the disk directory used for generated AI image/audio assets.
pub fn generated_assets_dir() -> PathBuf {
    media_cache_dir().join("assets")
}

/// Deletes any orphaned `.tmp` files left behind by interrupted writes inside `dir`.
pub fn cleanup_temp_files_in_dir(dir: &Path) -> u64 {
    let mut files = Vec::new();
    collect_cache_entries(dir, &mut files);
    let mut removed = 0u64;
    for (path, _, _) in files {
        if path.extension().and_then(|e| e.to_str()) == Some("tmp") && fs::remove_file(&path).is_ok()
        {
            removed += 1;
        }
    }
    removed
}

/// Runs startup maintenance: removes orphaned `.tmp` files and enforces the 2 GB LRU cap.
pub fn startup_maintenance() {
    let dir = media_cache_dir();
    let _ = cleanup_temp_files_in_dir(&dir);
    let _ = prune_cache_lru_in_dir(&dir, DEFAULT_MAX_CACHE_BYTES);
}

fn collect_cache_entries(dir: &Path, out: &mut Vec<(PathBuf, u64, u64)>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            collect_cache_entries(&path, out);
        } else if meta.is_file() {
            let stamp = meta
                .accessed()
                .or_else(|_| meta.modified())
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            out.push((path, meta.len(), stamp));
        }
    }
}

pub fn cache_stats_in_dir(dir: &Path, max_bytes: u64) -> CacheStats {
    let mut files = Vec::new();
    collect_cache_entries(dir, &mut files);
    let total_bytes: u64 = files.iter().map(|(_, len, _)| *len).sum();
    CacheStats {
        total_bytes,
        file_count: files.len() as u64,
        max_bytes,
        cache_dir: dir.to_string_lossy().into_owned(),
    }
}

pub fn cache_stats(max_bytes: u64) -> CacheStats {
    cache_stats_in_dir(&media_cache_dir(), max_bytes)
}

/// Evicts the least-recently-used files from `dir` until total disk usage is `<= max_bytes`.
pub fn prune_cache_lru_in_dir(dir: &Path, max_bytes: u64) -> CacheStats {
    let mut files = Vec::new();
    collect_cache_entries(dir, &mut files);
    let mut total_bytes: u64 = files.iter().map(|(_, len, _)| *len).sum();

    if total_bytes > max_bytes {
        // Oldest timestamp first
        files.sort_by_key(|(_, _, stamp)| *stamp);
        for (path, len, _) in &files {
            if total_bytes <= max_bytes {
                break;
            }
            if fs::remove_file(path).is_ok() {
                total_bytes = total_bytes.saturating_sub(*len);
            }
        }
    }

    cache_stats_in_dir(dir, max_bytes)
}

pub fn prune_cache_lru(max_bytes: u64) -> CacheStats {
    prune_cache_lru_in_dir(&media_cache_dir(), max_bytes)
}

/// Removes all cached media files inside `dir` and returns the updated stats.
pub fn clear_cache_in_dir(dir: &Path, max_bytes: u64) -> CacheStats {
    let mut files = Vec::new();
    collect_cache_entries(dir, &mut files);
    for (path, _, _) in files {
        let _ = fs::remove_file(path);
    }
    cache_stats_in_dir(dir, max_bytes)
}

pub fn clear_cache(max_bytes: u64) -> CacheStats {
    clear_cache_in_dir(&media_cache_dir(), max_bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_key_and_roundtrip_work_on_disk() {
        let tmp_src = std::env::temp_dir().join(format!(
            "sparta-cache-test-src-{}.bin",
            std::process::id()
        ));
        fs::write(&tmp_src, b"hello stickman media").unwrap();

        let key1 = cache_key_for_file(&tmp_src, "wave_92").expect("key1");
        let key2 = cache_key_for_file(&tmp_src, "wave_92").expect("key2");
        let key_other = cache_key_for_file(&tmp_src, "film_8x160").expect("key_other");
        assert_eq!(key1, key2);
        assert_ne!(key1, key_other);

        let payload = vec![10u8, 42, 128, 255];
        write_cached(&key1, &payload);
        assert_eq!(read_cached(&key1), Some(payload));

        let _ = fs::remove_file(media_cache_dir().join(&key1));
        let _ = fs::remove_file(&tmp_src);
    }

    #[test]
    fn lru_prune_evicts_until_under_limit_and_clear_empties_dir() {
        let dir = std::env::temp_dir().join(format!("sparta-lru-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("thumbs")).unwrap();

        let f1 = dir.join("thumbs").join("a.jpg");
        let f2 = dir.join("thumbs").join("b.jpg");
        let f3 = dir.join("thumbs").join("c.jpg");
        fs::write(&f1, vec![1u8; 400]).unwrap();
        fs::write(&f2, vec![2u8; 400]).unwrap();
        fs::write(&f3, vec![3u8; 400]).unwrap();

        let initial = cache_stats_in_dir(&dir, 500);
        assert_eq!(initial.total_bytes, 1200);
        assert_eq!(initial.file_count, 3);

        let after_prune = prune_cache_lru_in_dir(&dir, 500);
        assert!(after_prune.total_bytes <= 500);
        assert_eq!(after_prune.file_count, 1);

        let after_clear = clear_cache_in_dir(&dir, 500);
        assert_eq!(after_clear.total_bytes, 0);
        assert_eq!(after_clear.file_count, 0);

        let _ = fs::remove_dir_all(&dir);
    }
}
