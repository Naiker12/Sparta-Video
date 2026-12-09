import {
  forgetSessionKey,
  getSessionKey,
  setSessionKey,
} from '../features/editor/services/ai-provider-registry'
import type { PlatformNative } from './native'

export function createWebNative(): PlatformNative {
  return {
    isDesktop: false,
    resolveMediaUrl(): string | null {
      return null
    },
    async probeMedia() {
      return null
    },
    async waveformPeaks() {
      return null
    },
    async detectSilence() {
      return null
    },
    async makeFilmstrip() {
      return null
    },
    async detectScenes() {
      return null
    },
    async makeProxy() {
      return null
    },
    secrets: {
      async isConfigured(profileId: string): Promise<boolean> {
        return Boolean(getSessionKey(profileId))
      },
      async store(profileId: string, apiKey: string): Promise<void> {
        setSessionKey(profileId, apiKey)
      },
      async remove(profileId: string): Promise<void> {
        forgetSessionKey(profileId)
      },
    },
  }
}
