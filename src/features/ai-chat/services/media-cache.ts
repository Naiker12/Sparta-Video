import { invoke, isTauri } from '@tauri-apps/api/core'

export interface MediaCacheStats {
  totalBytes: number
  fileCount: number
  maxBytes: number
  cacheDir: string
}

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024 * 1024

export async function getMediaCacheStats(): Promise<MediaCacheStats> {
  if (!isTauri()) {
    return { totalBytes: 0, fileCount: 0, maxBytes: DEFAULT_MAX_BYTES, cacheDir: '' }
  }
  return invoke<MediaCacheStats>('get_media_cache_stats')
}

export async function pruneMediaCache(maxBytes?: number): Promise<MediaCacheStats> {
  if (!isTauri()) {
    return { totalBytes: 0, fileCount: 0, maxBytes: maxBytes ?? DEFAULT_MAX_BYTES, cacheDir: '' }
  }
  return invoke<MediaCacheStats>('prune_media_cache', { maxBytes })
}

export async function clearMediaCache(): Promise<MediaCacheStats> {
  if (!isTauri()) {
    return { totalBytes: 0, fileCount: 0, maxBytes: DEFAULT_MAX_BYTES, cacheDir: '' }
  }
  return invoke<MediaCacheStats>('clear_media_cache')
}

export function formatCacheBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let idx = 0
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx += 1
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`
}
