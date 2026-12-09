import { isTauri } from '@tauri-apps/api/core'
import { createTauriNative } from './tauri-native'
import { createWebNative } from './web-native'

export interface NativeMediaProbe {
  durationSecs: number | null
  width: number | null
  height: number | null
  fps: number | null
  videoCodec: string | null
  audioCodec: string | null
  rotation: number
  fileSizeBytes: number
}

export interface NativeSilenceRegion {
  start: number
  end: number
  duration: number
}

export interface PlatformNative {
  readonly isDesktop: boolean
  /** Converts a local filesystem path into a playable asset:// URL on desktop, or returns null on web. */
  resolveMediaUrl(localPath: string): string | null
  /** Probes a local media file natively (returns null on web). */
  probeMedia(localPath: string): Promise<NativeMediaProbe | null>
  /** Decodes waveform peaks (0..1) via binary IPC on desktop, or returns null on web. */
  waveformPeaks(localPath: string, bars?: number): Promise<number[] | null>
  /** Detects silence regions natively via symphonia on desktop, or returns null on web. */
  detectSilence(localPath: string, thresholdDb?: number, minDurationSecs?: number): Promise<NativeSilenceRegion[] | null>
  /** Extracts a JPEG filmstrip sprite sheet via binary IPC on desktop, or returns null on web. */
  makeFilmstrip(localPath: string, frames?: number, thumbWidth?: number): Promise<Blob | null>
  /** Detects scene-change timestamps natively on desktop, or returns null on web. */
  detectScenes(localPath: string, threshold?: number): Promise<number[] | null>
  /** Generates (or returns cached) a lightweight editing proxy path on desktop, or returns null on web. */
  makeProxy(localPath: string, maxHeight?: number): Promise<string | null>
  /** Stores, checks, or removes provider secrets in OS keyring (desktop) or session memory (web). */
  secrets: {
    isConfigured(profileId: string): Promise<boolean>
    store(profileId: string, apiKey: string): Promise<void>
    remove(profileId: string): Promise<void>
  }
}

let cachedNative: PlatformNative | null = null

export function getNativePlatform(): PlatformNative {
  if (cachedNative) return cachedNative
  let desktop: boolean
  try {
    desktop = typeof window !== 'undefined' && isTauri()
  } catch {
    desktop = false
  }
  cachedNative = desktop ? createTauriNative() : createWebNative()
  return cachedNative
}

export const native: PlatformNative = new Proxy({} as PlatformNative, {
  get(_target, prop) {
    const impl = getNativePlatform()
    return impl[prop as keyof PlatformNative]
  },
})
