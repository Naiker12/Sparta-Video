import type { ExportPresetId, ExportSettings } from './contracts'

export const EXPORT_PRESETS: Record<ExportPresetId, {
  label: string
  description: string
  width: number
  height: number
  frameRate: number
  bitrateMbps: number
  format: 'webm' | 'mp4' | 'wav'
}> = {
  'web-1080p': {
    label: '1080p Full HD (MP4 / Web)',
    description: '1920 × 1080 · 30 fps · 8 Mbps',
    width: 1920,
    height: 1080,
    frameRate: 30,
    bitrateMbps: 8,
    format: 'mp4',
  },
  'social-vertical': {
    label: '1080p Vertical (TikTok / Reels / Shorts)',
    description: '1080 × 1920 · 30 fps · 8 Mbps',
    width: 1080,
    height: 1920,
    frameRate: 30,
    bitrateMbps: 8,
    format: 'mp4',
  },
  'uhd-4k': {
    label: '4K Ultra HD (Master)',
    description: '3840 × 2160 · 30 fps · 25 Mbps',
    width: 3840,
    height: 2160,
    frameRate: 30,
    bitrateMbps: 25,
    format: 'mp4',
  },
  'fast-720p': {
    label: '720p HD Rápido (Borrador)',
    description: '1280 × 720 · 30 fps · 4 Mbps',
    width: 1280,
    height: 720,
    frameRate: 30,
    bitrateMbps: 4,
    format: 'mp4',
  },
  'audio-only': {
    label: 'Audio Master (Mixdown estéreo)',
    description: 'WAV · PCM 48 kHz · 24/16-bit · Estéreo',
    width: 1920,
    height: 1080,
    frameRate: 30,
    bitrateMbps: 1.5,
    format: 'wav',
  },
}

export function getDefaultExportSettings(projectName: string, preset: ExportPresetId = 'web-1080p'): ExportSettings {
  const p = EXPORT_PRESETS[preset]
  const safeName = projectName.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'video_export'
  return {
    preset,
    format: p.format,
    width: p.width,
    height: p.height,
    frameRate: p.frameRate,
    bitrateMbps: p.bitrateMbps,
    fileName: `${safeName}.${p.format}`,
    range: 'entire',
  }
}
