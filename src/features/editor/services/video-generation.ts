import type { MediaItem } from '../model'
import { Channel, convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core'
import { useEditorStore } from '../editor-store'
import { getSessionKey, type ProviderProfile } from './ai-provider-registry'
import type { AIVideoGuide } from './ai-operations'
import { storeMediaFile } from './media-storage'

export type VideoAspectRatio = '16:9' | '9:16' | '1:1'

export type VideoCameraMotion =
  | 'static'
  | 'slow-pan'
  | 'dolly-in'
  | 'tracking'
  | 'aerial-drone'
  | 'handheld'

export type VideoStylePresetId =
  | 'cinematic'
  | 'commercial'
  | 'documentary'
  | 'vertical-viral'
  | 'anime'
  | 'custom'

export interface VideoScenePlan {
  id: string
  title: string
  prompt: string
  audioOrText?: string
  cameraMotion: VideoCameraMotion
  durationSeconds: number
  status: 'idle' | 'queued' | 'generating' | 'done' | 'error'
  progressLabel?: string
  videoUrl?: string
  blob?: Blob
  mimeType?: string
  assetId?: string
  error?: string
}

export const VIDEO_STYLE_PRESETS: Record<VideoStylePresetId, { label: string; labelEn: string; promptSuffix: string }> = {
  cinematic: {
    label: 'Cinematográfico',
    labelEn: 'Cinematic',
    promptSuffix: 'cinematic 35mm film look, shallow depth of field, natural volumetric lighting, high dynamic range, ultra crisp',
  },
  commercial: {
    label: 'Comercial Pro',
    labelEn: 'Pro Commercial',
    promptSuffix: 'studio commercial lighting, clean sharp focus, vibrant balanced colors, polished advertising grade',
  },
  documentary: {
    label: 'Documental',
    labelEn: 'Documentary',
    promptSuffix: 'authentic documentary cinematography, realistic textures, natural daylight, grounded camera framing',
  },
  'vertical-viral': {
    label: 'Viral 9:16',
    labelEn: 'Viral 9:16',
    promptSuffix: 'dynamic modern social media visual, high contrast, energetic framing, crisp subject separation',
  },
  anime: {
    label: 'Anime / Ilustrado',
    labelEn: 'Anime / Illustrated',
    promptSuffix: 'high-budget theatrical anime style, rich painterly backgrounds, expressive lighting, fluid motion',
  },
  custom: {
    label: 'Sin filtro extra',
    labelEn: 'No extra style',
    promptSuffix: '',
  },
}

export const CAMERA_MOTION_LABELS: Record<VideoCameraMotion, { es: string; en: string; promptHint: string }> = {
  static: { es: 'Plano fijo', en: 'Locked shot', promptHint: 'steady locked tripod camera' },
  'slow-pan': { es: 'Paneo suave', en: 'Slow pan', promptHint: 'smooth slow horizontal pan' },
  'dolly-in': { es: 'Zoom / Dolly in', en: 'Dolly in', promptHint: 'subtle cinematic dolly-in camera movement' },
  tracking: { es: 'Travelling', en: 'Tracking shot', promptHint: 'fluid lateral tracking shot following the subject' },
  'aerial-drone': { es: 'Dron aéreo', en: 'Aerial drone', promptHint: 'sweeping elevated aerial drone shot' },
  handheld: { es: 'Cámara en mano', en: 'Handheld', promptHint: 'subtle organic handheld camera motion' },
}

export function composeScenePrompt(input: {
  scenePrompt: string
  cameraMotion: VideoCameraMotion
  stylePreset: VideoStylePresetId
  continuityPrompt?: string
  sceneIndex?: number
  totalScenes?: number
}): string {
  const parts: string[] = [input.scenePrompt.trim()]
  const cameraHint = CAMERA_MOTION_LABELS[input.cameraMotion]?.promptHint
  if (cameraHint) parts.push(cameraHint)
  const styleSuffix = VIDEO_STYLE_PRESETS[input.stylePreset]?.promptSuffix
  if (styleSuffix) parts.push(styleSuffix)
  if (input.continuityPrompt?.trim()) {
    parts.push(`Visual continuity across all scenes: ${input.continuityPrompt.trim()}`)
  }
  if (input.sceneIndex !== undefined && input.totalScenes && input.totalScenes > 1) {
    parts.push(`Scene ${input.sceneIndex + 1} of ${input.totalScenes} in a cohesive multi-scene sequence`)
  }
  return parts.filter(Boolean).join('. ')
}

function parseTimeRangeDuration(timeRange?: string): number {
  if (!timeRange) return 5
  const matches = [...timeRange.matchAll(/(\d+):(\d{2})/g)]
  if (matches.length >= 2) {
    const startSec = Number(matches[0][1]) * 60 + Number(matches[0][2])
    const endSec = Number(matches[1][1]) * 60 + Number(matches[1][2])
    const diff = endSec - startSec
    if (diff >= 3 && diff <= 12) return diff
  }
  return 5
}

export function parseGuideToVideoScenes(guide: AIVideoGuide): VideoScenePlan[] {
  const scenes = guide.scenes ?? []
  if (scenes.length === 0) {
    return [
      {
        id: crypto.randomUUID(),
        title: 'Escena 1 · Gancho',
        prompt: guide.hook || guide.objective,
        cameraMotion: 'dolly-in',
        durationSeconds: 5,
        status: 'idle',
      },
    ]
  }
  return scenes.map((scene, idx) => ({
    id: crypto.randomUUID(),
    title: scene.title || `Escena ${idx + 1}`,
    prompt: scene.visual,
    audioOrText: scene.audioOrText,
    cameraMotion: idx === 0 ? 'dolly-in' : idx % 2 === 0 ? 'tracking' : 'slow-pan',
    durationSeconds: parseTimeRangeDuration(scene.timeRange),
    status: 'idle',
  }))
}

async function fetchVideoBlob(url: string, headers: Record<string, string> = {}): Promise<{ blob: Blob; mimeType: string }> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(120_000) })
  if (!response.ok) {
    throw new Error(`No se pudo descargar el video generado (HTTP ${response.status}).`)
  }
  const blob = await response.blob()
  const mimeType = blob.type || response.headers.get('content-type') || 'video/mp4'
  return { blob, mimeType }
}

function base64ToBlob(base64: string, mimeType = 'video/mp4'): Blob {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mimeType })
}

async function sleep(ms: number, signal?: AbortSignal) {
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      window.clearTimeout(timer)
      reject(new DOMException('Cancelado', 'AbortError'))
    }, { once: true })
  })
}

export async function generateVideoClip(input: {
  profile: ProviderProfile
  modelId: string
  prompt: string
  aspectRatio: VideoAspectRatio
  durationSeconds: number
  onProgress?: (label: string) => void
  signal?: AbortSignal
}): Promise<{ blob: Blob; mimeType: string; sourcePath?: string; assetId?: string }> {
  const { profile, modelId, prompt, aspectRatio, durationSeconds, onProgress, signal } = input

  // Desktop (Tauri): run in Rust using OS keyring key and stream MP4 directly to disk.
  if (isTauri()) {
    const requestId = `video-${crypto.randomUUID()}`
    const channel = new Channel<{ type: string; label?: string }>()
    channel.onmessage = (event) => {
      if (event.label) onProgress?.(event.label)
    }
    const onAbort = () => {
      void invoke('chat_cancel', { requestId }).catch(() => {})
    }
    if (signal) {
      if (signal.aborted) {
        throw new DOMException('Cancelado', 'AbortError')
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    try {
      const disk = await invoke<{
        assetId: string
        videoPath: string
        mimeType: string
        sizeBytes: number
      }>('generate_ai_video_asset', {
        request: {
          requestId,
          profileId: profile.id,
          kind: profile.kind,
          baseUrl: profile.baseUrl,
          modelId,
          prompt,
          aspectRatio,
          durationSeconds,
        },
        onEvent: channel,
      })
      const localRes = await fetch(convertFileSrc(disk.videoPath))
      const blob = await localRes.blob()
      return {
        blob,
        mimeType: disk.mimeType || blob.type || 'video/mp4',
        sourcePath: disk.videoPath,
        assetId: disk.assetId,
      }
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  const base = profile.baseUrl.replace(/\/+$/, '')
  const apiKey = getSessionKey(profile.id)

  // 1. Google Veo / Flow API (Gemini predictLongRunning)
  if (profile.kind === 'veo' || (profile.kind === 'gemini' && /veo/i.test(modelId))) {
    if (!apiKey) {
      throw new Error('Introduce tu clave API de Google AI / Veo en Preferencias → IA y Proveedores.')
    }
    onProgress?.('Enviando escena a Google Veo…')
    const endpoint = `${base}/models/${encodeURIComponent(modelId)}:predictLongRunning`
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: {
          aspectRatio,
          durationSeconds: Math.min(8, Math.max(4, Math.round(durationSeconds))),
        },
      }),
      signal: signal ?? AbortSignal.timeout(60_000),
    })
    const payload = await response.json().catch(() => null) as {
      name?: string
      done?: boolean
      error?: { message?: string }
      response?: { generateVideoResponse?: { generatedSamples?: { video?: { uri?: string } }[] } }
    } | null
    if (!response.ok) {
      throw new Error(payload?.error?.message || `Google Veo respondió con HTTP ${response.status}.`)
    }

    let op = payload
    const opName = op?.name
    for (let attempt = 0; attempt < 60 && op && !op.done && opName; attempt += 1) {
      onProgress?.(`Renderizando en Google Veo (${(attempt + 1) * 4}s)…`)
      await sleep(4000, signal)
      const pollRes = await fetch(`${base}/${opName.replace(/^\/+/, '')}`, {
        headers: { 'x-goog-api-key': apiKey },
        signal,
      })
      op = await pollRes.json().catch(() => null)
      if (!pollRes.ok) {
        throw new Error(op?.error?.message || `Error consultando estado de Veo (HTTP ${pollRes.status}).`)
      }
    }
    if (op?.error?.message) throw new Error(op.error.message)
    const videoUri = op?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri
    if (!videoUri) {
      throw new Error('Google Veo terminó sin devolver una URL de video.')
    }
    onProgress?.('Descargando clip generado…')
    return fetchVideoBlob(videoUri, { 'x-goog-api-key': apiKey })
  }

  // 2. Fal.ai Queue API (Kling, Wan, Luma, Hailuo)
  if (profile.kind === 'fal') {
    if (!apiKey) throw new Error('Introduce tu clave API de Fal.ai en Preferencias → IA y Proveedores.')
    onProgress?.('Encolando escena en Fal.ai…')
    const submitRes = await fetch(`${base}/${modelId.replace(/^\/+/, '')}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Key ${apiKey}` },
      body: JSON.stringify({
        prompt,
        aspect_ratio: aspectRatio,
        duration: String(Math.min(10, Math.max(5, Math.round(durationSeconds)))),
      }),
      signal: signal ?? AbortSignal.timeout(60_000),
    })
    const queued = await submitRes.json().catch(() => null) as {
      status_url?: string
      response_url?: string
      video?: { url?: string }
      detail?: string
      message?: string
    } | null
    if (!submitRes.ok) {
      throw new Error(queued?.detail || queued?.message || `Fal.ai respondió con HTTP ${submitRes.status}.`)
    }
    if (queued?.video?.url) {
      onProgress?.('Descargando video de Fal.ai…')
      return fetchVideoBlob(queued.video.url)
    }
    if (queued?.status_url && queued?.response_url) {
      for (let attempt = 0; attempt < 75; attempt += 1) {
        onProgress?.(`Renderizando en Fal.ai (${(attempt + 1) * 4}s)…`)
        await sleep(4000, signal)
        const statusRes = await fetch(queued.status_url, {
          headers: { Authorization: `Key ${apiKey}` },
          signal,
        })
        const statusJson = await statusRes.json().catch(() => null) as { status?: string } | null
        if (statusJson?.status === 'COMPLETED') {
          const resultRes = await fetch(queued.response_url, {
            headers: { Authorization: `Key ${apiKey}` },
            signal,
          })
          const resultJson = await resultRes.json().catch(() => null) as { video?: { url?: string } } | null
          if (resultJson?.video?.url) {
            onProgress?.('Descargando clip generado…')
            return fetchVideoBlob(resultJson.video.url)
          }
          break
        }
        if (statusJson?.status === 'FAILED') {
          throw new Error('Fal.ai reportó un error al renderizar esta escena.')
        }
      }
    }
    throw new Error('Fal.ai no devolvió un video descargable a tiempo.')
  }

  // 3. Runway API
  if (profile.kind === 'runway') {
    if (!apiKey) throw new Error('Introduce tu clave API de Runway en Preferencias → IA y Proveedores.')
    onProgress?.('Enviando tarea a Runway…')
    const ratio = aspectRatio === '9:16' ? '720:1280' : aspectRatio === '1:1' ? '960:960' : '1280:720'
    const submitRes = await fetch(`${base}/text_to_video`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
      },
      body: JSON.stringify({
        model: modelId,
        promptText: prompt,
        ratio,
        duration: durationSeconds >= 8 ? 10 : 5,
      }),
      signal: signal ?? AbortSignal.timeout(60_000),
    })
    const created = await submitRes.json().catch(() => null) as { id?: string; error?: string } | null
    if (!submitRes.ok || !created?.id) {
      throw new Error(created?.error || `Runway respondió con HTTP ${submitRes.status}.`)
    }
    for (let attempt = 0; attempt < 75; attempt += 1) {
      onProgress?.(`Renderizando en Runway (${(attempt + 1) * 4}s)…`)
      await sleep(4000, signal)
      const pollRes = await fetch(`${base}/tasks/${encodeURIComponent(created.id)}`, {
        headers: { Authorization: `Bearer ${apiKey}`, 'X-Runway-Version': '2024-11-06' },
        signal,
      })
      const task = await pollRes.json().catch(() => null) as { status?: string; output?: string[]; failure?: string } | null
      if (task?.status === 'SUCCEEDED' && task.output?.[0]) {
        onProgress?.('Descargando clip de Runway…')
        return fetchVideoBlob(task.output[0])
      }
      if (task?.status === 'FAILED') {
        throw new Error(task.failure || 'Runway falló al generar esta escena.')
      }
    }
    throw new Error('La tarea de Runway excedió el tiempo de espera.')
  }

  // 4. Local Video API / OpenAI-compatible (/videos/generations)
  onProgress?.('Generando video en servidor compatible / local…')
  const endpoint = `${base}/videos/generations`
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: modelId,
      prompt,
      aspect_ratio: aspectRatio,
      duration: durationSeconds,
    }),
    signal: signal ?? AbortSignal.timeout(180_000),
  })
  if (!response.ok) {
    const errBody = await response.json().catch(() => null) as { error?: { message?: string }; message?: string } | null
    throw new Error(errBody?.error?.message || errBody?.message || `El servidor de video respondió con HTTP ${response.status}.`)
  }
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.startsWith('video/')) {
    const blob = await response.blob()
    return { blob, mimeType: contentType }
  }
  const json = await response.json().catch(() => null) as {
    url?: string
    video_url?: string
    b64_json?: string
    data?: { url?: string; b64_json?: string }[]
  } | null
  const directUrl = json?.url || json?.video_url || json?.data?.[0]?.url
  if (directUrl) {
    onProgress?.('Descargando video generado…')
    return fetchVideoBlob(directUrl, apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
  }
  const b64 = json?.b64_json || json?.data?.[0]?.b64_json
  if (b64) {
    return { blob: base64ToBlob(b64, 'video/mp4'), mimeType: 'video/mp4' }
  }
  throw new Error('El endpoint de video no devolvió un archivo MP4, URL ni base64 válido.')
}

/**
 * Stores every generated scene clip in local media storage and stitches them
 * sequentially onto the timeline with scene markers (forming a long-form video).
 */
export async function insertGeneratedScenesIntoTimeline(
  scenes: VideoScenePlan[],
  options?: { startAt?: number; addMarkers?: boolean },
): Promise<{ inserted: number; totalDuration: number }> {
  const readyScenes = scenes.filter((scene) => scene.status === 'done' && scene.blob)
  if (readyScenes.length === 0) return { inserted: 0, totalDuration: 0 }

  const store = useEditorStore.getState()
  let cursor = options?.startAt ?? store.playhead
  let inserted = 0
  let totalDuration = 0

  for (let i = 0; i < readyScenes.length; i += 1) {
    const scene = readyScenes[i]
    if (!scene.blob) continue
    const ext = scene.mimeType?.includes('webm') ? 'webm' : 'mp4'
    const safeTitle = scene.title.slice(0, 32).replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || `escena-${i + 1}`
    const filename = `${safeTitle}.${ext}`
    const assetId = scene.assetId ?? `ai-video-${crypto.randomUUID()}`
    const sizeMb = (scene.blob.size / 1_000_000).toFixed(1)

    const asset: MediaItem = {
      id: assetId,
      title: scene.title,
      detail: `IA VIDEO · ${scene.durationSeconds}s · ${sizeMb} MB`,
      thumb: 'scene',
      type: 'video',
      status: 'ready',
      durationSeconds: scene.durationSeconds,
    }

    const file = new File([scene.blob], filename, { type: scene.mimeType || 'video/mp4' })
    try {
      await storeMediaFile(assetId, file)
    } catch {
      /* keep asset in store even if IDB is unavailable */
    }

    const current = useEditorStore.getState()
    if (!current.assets.some((item) => item.id === assetId)) {
      current.addAssets([asset])
    }
    const clipId = useEditorStore.getState().addMedia(asset, cursor)
    if (clipId) {
      if (options?.addMarkers !== false) {
        useEditorStore.getState().addMarker(cursor, scene.title)
      }
      cursor += scene.durationSeconds
      totalDuration += scene.durationSeconds
      inserted += 1
    }
  }

  return { inserted, totalDuration }
}
