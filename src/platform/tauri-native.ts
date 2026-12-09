import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import type { NativeMediaProbe, NativeSilenceRegion, PlatformNative } from './native'

export function createTauriNative(): PlatformNative {
  return {
    isDesktop: true,
    resolveMediaUrl(localPath: string): string | null {
      if (!localPath.trim()) return null
      return convertFileSrc(localPath)
    },
    async probeMedia(localPath: string): Promise<NativeMediaProbe | null> {
      return invoke<NativeMediaProbe>('probe_media', { path: localPath })
    },
    async waveformPeaks(localPath: string, bars = 92): Promise<number[] | null> {
      const raw = await invoke<ArrayBuffer>('waveform_peaks', { path: localPath, bars })
      const bytes = new Uint8Array(raw)
      const normalized = new Array<number>(bytes.length)
      for (let i = 0; i < bytes.length; i += 1) {
        normalized[i] = Math.max(0.025, bytes[i] / 255)
      }
      return normalized
    },
    async detectSilence(
      localPath: string,
      thresholdDb = -38,
      minDurationSecs = 0.6,
    ): Promise<NativeSilenceRegion[] | null> {
      return invoke<NativeSilenceRegion[]>('detect_silence', {
        path: localPath,
        thresholdDb,
        minDurationSecs,
      })
    },
    async makeFilmstrip(localPath: string, frames = 8, thumbWidth = 160): Promise<Blob | null> {
      const raw = await invoke<ArrayBuffer>('make_filmstrip', {
        path: localPath,
        frames,
        thumbWidth,
      })
      return new Blob([raw], { type: 'image/jpeg' })
    },
    async detectScenes(localPath: string, threshold = 0.35): Promise<number[] | null> {
      return invoke<number[]>('detect_scenes', { path: localPath, threshold })
    },
    async makeProxy(localPath: string, maxHeight = 540): Promise<string | null> {
      return invoke<string>('make_proxy', { path: localPath, maxHeight })
    },
    secrets: {
      async isConfigured(profileId: string): Promise<boolean> {
        return invoke<boolean>('provider_api_key_configured', { profileId })
      },
      async store(profileId: string, apiKey: string): Promise<void> {
        await invoke('store_provider_api_key', { profileId, apiKey })
      },
      async remove(profileId: string): Promise<void> {
        await invoke('delete_provider_api_key', { profileId })
      },
    },
  }
}
