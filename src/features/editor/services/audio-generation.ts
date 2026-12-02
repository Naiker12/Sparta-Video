import { invoke, isTauri } from '@tauri-apps/api/core'
import type { ProviderProfile } from './ai-provider-registry'
import { getSessionKey } from './ai-provider-registry'

export type ElevenLabsVoice = { id: string; name: string; category?: string | null }
export type AudioTask = 'voice' | 'audio'

export const GEMINI_TTS_VOICES: ElevenLabsVoice[] = [
  { id: 'Kore', name: 'Kore · Firme y clara', category: 'Gemini TTS' },
  { id: 'Puck', name: 'Puck · Dinámica y cercana', category: 'Gemini TTS' },
  { id: 'Zephyr', name: 'Zephyr · Brillante y moderna', category: 'Gemini TTS' },
  { id: 'Charon', name: 'Charon · Informativa y profunda', category: 'Gemini TTS' },
  { id: 'Fenrir', name: 'Fenrir · Enérgica (Reels / Shorts)', category: 'Gemini TTS' },
  { id: 'Aoede', name: 'Aoede · Cálida y narrativa', category: 'Gemini TTS' },
]

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * Wraps raw 16-bit little-endian mono PCM (Gemini TTS audio/L16;rate=24000) into a standard RIFF/WAVE Blob.
 */
function pcm16ToWavBlob(pcmBytes: Uint8Array, sampleRate = 24000, channels = 1): Blob {
  const byteRate = sampleRate * channels * 2
  const blockAlign = channels * 2
  const buffer = new ArrayBuffer(44 + pcmBytes.length)
  const view = new DataView(buffer)
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + pcmBytes.length, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, channels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, byteRate, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true) // 16-bit
  writeStr(36, 'data')
  view.setUint32(40, pcmBytes.length, true)
  new Uint8Array(buffer, 44).set(pcmBytes)
  return new Blob([buffer], { type: 'audio/wav' })
}

export async function generateGeminiTTS(input: {
  profile: ProviderProfile
  modelId: string
  text: string
  voiceName?: string
  signal?: AbortSignal
}): Promise<{ blob: Blob; mimeType: string; extension: 'wav' | 'mp3' }> {
  const { profile, modelId, text, voiceName = 'Kore', signal } = input

  // Desktop (Tauri): route through Rust so WebView CSP never blocks Gemini TTS and keys stay in keyring.
  if (isTauri()) {
    const native = await invoke<{ dataBase64: string; mimeType: string; extension: string }>('generate_gemini_tts', {
      request: {
        profileId: profile.id,
        baseUrl: profile.baseUrl,
        modelId,
        text,
        voiceName,
      },
    })
    const rawBytes = base64ToBytes(native.dataBase64)
    if (native.mimeType.includes('L16') || native.mimeType.includes('pcm')) {
      const rateMatch = native.mimeType.match(/rate=(\d+)/)
      const rate = rateMatch ? Number(rateMatch[1]) : 24000
      return { blob: pcm16ToWavBlob(rawBytes, rate, 1), mimeType: 'audio/wav', extension: 'wav' }
    }
    const ext = native.extension === 'mp3' ? 'mp3' : 'wav'
    return { blob: new Blob([rawBytes.buffer as ArrayBuffer], { type: native.mimeType }), mimeType: native.mimeType, extension: ext }
  }

  const key = getSessionKey(profile.id)
  if (!key) {
    throw new Error('Introduce tu clave API de Google Gemini en Preferencias → IA y Proveedores para generar voz.')
  }
  const base = profile.baseUrl.replace(/\/+$/, '')
  const endpoint = `${base}/models/${encodeURIComponent(modelId)}:generateContent`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    }),
    signal: signal ?? AbortSignal.timeout(90_000),
  })
  const body = await response.json().catch(() => null) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string }
        }>
      }
    }>
    error?: { message?: string }
  } | null
  if (!response.ok) {
    throw new Error(body?.error?.message || `Google Gemini TTS respondió con HTTP ${response.status}.`)
  }
  const inline = body?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData
  if (!inline?.data) {
    throw new Error('Gemini TTS no devolvió datos de audio en la respuesta.')
  }
  const rawBytes = base64ToBytes(inline.data)
  const mime = (inline.mimeType || 'audio/L16;rate=24000').toLowerCase()
  if (mime.includes('l16') || mime.includes('pcm')) {
    const rateMatch = mime.match(/rate=(\d+)/)
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000
    return { blob: pcm16ToWavBlob(rawBytes, sampleRate, 1), mimeType: 'audio/wav', extension: 'wav' }
  }
  const extension = mime.includes('mpeg') || mime.includes('mp3') ? 'mp3' : 'wav'
  return { blob: new Blob([rawBytes.buffer as ArrayBuffer], { type: inline.mimeType || 'audio/wav' }), mimeType: inline.mimeType || 'audio/wav', extension }
}

export async function listElevenLabsVoices(profile: ProviderProfile): Promise<ElevenLabsVoice[]> {
  if (isTauri()) return invoke<ElevenLabsVoice[]>('list_elevenlabs_voices', { profileId: profile.id, baseUrl: profile.baseUrl })
  const key = getSessionKey(profile.id)
  if (!key) throw new Error('Vuelve a cargar los modelos e introduce la clave API en esta sesión.')
  const root = profile.baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '')
  const response = await fetch(`${root}/v2/voices?page_size=100`, { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`ElevenLabs respondió con HTTP ${response.status}.`)
  const body = await response.json() as { voices?: { voice_id: string; name: string; category?: string }[] }
  return (body.voices ?? []).map((voice) => ({ id: voice.voice_id, name: voice.name, category: voice.category }))
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  const block = 0x8000
  for (let offset = 0; offset < bytes.length; offset += block) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + block, bytes.length)))
  }
  return btoa(binary)
}

export async function generateElevenLabsAudio(input: {
  profile: ProviderProfile
  modelId: string
  task: AudioTask
  text: string
  voiceId?: string
  durationSeconds?: number
}): Promise<string> {
  const { profile, modelId, task, text, voiceId, durationSeconds } = input
  if (isTauri()) return invoke<string>('generate_elevenlabs_audio', {
    request: { profileId: profile.id, baseUrl: profile.baseUrl, modelId, task, text, voiceId: voiceId ?? null, durationSeconds: durationSeconds ?? null },
  })

  const key = getSessionKey(profile.id)
  if (!key) throw new Error('Vuelve a cargar los modelos e introduce la clave API en esta sesión.')
  const base = profile.baseUrl.replace(/\/+$/, '')
  const endpoint = task === 'voice'
    ? `${base}/text-to-speech/${encodeURIComponent(voiceId ?? '')}?output_format=mp3_44100_128`
    : `${base}/sound-generation?output_format=mp3_44100_128`
  const payload: Record<string, unknown> = { text, model_id: modelId }
  if (task === 'audio' && durationSeconds) payload.duration_seconds = durationSeconds
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(90_000),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: string; message?: string } | null
    throw new Error(body?.detail || body?.message || `ElevenLabs respondió con HTTP ${response.status}.`)
  }
  return bytesToBase64(new Uint8Array(await response.arrayBuffer()))
}
