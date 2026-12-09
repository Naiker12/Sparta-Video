import { useEditorStore } from '../editor-store'
import type { MediaItem } from '../model'
import type { AIVideoGuide } from './ai-operations'
import { applyAIOperations } from './ai-operations'
import { readProviderRegistry, type AITask, type ProviderRegistry } from './ai-provider-registry'
import { generateElevenLabsAudio, generateGeminiTTS } from './audio-generation'
import { generateAIImage, type ImageAspectRatio } from './image-generation'
import { storeMediaFile } from './media-storage'
import { parseGuideToVideoScenes } from './video-generation'

export type SubagentStageId = 'director' | 'visual' | 'voice' | 'editor'
export type SubagentStageStatus = 'pending' | 'running' | 'done' | 'skipped' | 'error'

export interface SubagentStageState {
  id: SubagentStageId
  title: string
  status: SubagentStageStatus
  detail?: string
}

export interface ProductionPipelineResult {
  imagesCreated: number
  audioCreated: boolean
  clipsMounted: number
  markersAdded: number
  subtitlesAdded: boolean
}

function resolveAssigned(registry: ProviderRegistry, task: AITask) {
  const key = registry.assignments[task] ?? ''
  const idx = key.indexOf('::')
  if (idx < 0) return null
  const profileId = key.slice(0, idx)
  const modelId = key.slice(idx + 2)
  const profile = registry.profiles.find((p) => p.id === profileId)
  const model = profile?.models.find((m) => m.id === modelId)
  return profile && model ? { profile, model } : null
}

function detectAspectRatio(): ImageAspectRatio {
  const { width, height } = useEditorStore.getState().sequence
  if (height > width) return '9:16'
  if (Math.abs(width - height) <= 32) return '1:1'
  return '16:9'
}

function isStickmanGuide(guide: AIVideoGuide): boolean {
  const corpus = [
    guide.objective,
    guide.format,
    guide.hook,
    ...(guide.scenes ?? []).map((s) => `${s.title} ${s.visual}`),
  ]
    .filter(Boolean)
    .join(' ')
  return /stickman|stick\s*figure|monigote|palitos|whiteboard/i.test(corpus)
}

function buildSceneVisualPrompt(scenePrompt: string, guide: AIVideoGuide): string {
  if (isStickmanGuide(guide)) {
    return `${scenePrompt}. Style Bible: 2D Stickman animation frame, clean bold black ink outlines, expressive minimalist stick figure character, consistent stroke weight, clean uncluttered flat 2D background, cohesive series look, no photorealism.`
  }
  return `${scenePrompt}. Style: ${guide.objective}. Cohesive visual style, crisp framing, clean composition.`
}

async function measureAudioDurationSeconds(blob: Blob, fallbackSeconds: number): Promise<number> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return fallbackSeconds
    const ctx = new AudioCtx()
    try {
      const arrayBuf = await blob.arrayBuffer()
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0))
      if (Number.isFinite(decoded.duration) && decoded.duration > 0.2) {
        return Math.round(decoded.duration * 10) / 10
      }
    } finally {
      await ctx.close().catch(() => {})
    }
  } catch {
    /* fallback to estimate in headless/unsupported decoders */
  }
  return fallbackSeconds
}

export function createInitialPipelineStages(): SubagentStageState[] {
  return [
    { id: 'director', title: 'Subagente Director · Escenas y guion', status: 'pending' },
    { id: 'visual', title: 'Subagente Visual · Imágenes por escena', status: 'pending' },
    { id: 'voice', title: 'Subagente de Voz · Locución TTS', status: 'pending' },
    { id: 'editor', title: 'Subagente Montador · Línea de tiempo', status: 'pending' },
  ]
}

/**
 * Orchestrates 4 specialized sub-agents from an AIVideoGuide:
 * 1. Director: extracts scenes, timings, aspect ratio & narration.
 * 2. Visual: generates scene visuals via Gemini Imagen 3 / Flash Image / OpenAI and saves to library.
 * 3. Voice: generates narration audio via Gemini 2.5 Flash TTS or ElevenLabs and saves to library.
 * 4. Editor: mounts visuals, voiceover, scene markers & dynamic subtitles onto the real timeline.
 */
export async function runGuideProductionPipeline(
  guide: AIVideoGuide,
  onUpdate: (stages: SubagentStageState[]) => void,
  signal?: AbortSignal,
): Promise<ProductionPipelineResult> {
  const stages = createInitialPipelineStages()
  const patchStage = (id: SubagentStageId, status: SubagentStageStatus, detail?: string) => {
    const idx = stages.findIndex((s) => s.id === id)
    if (idx >= 0) {
      stages[idx] = { ...stages[idx], status, detail }
      onUpdate([...stages])
    }
  }

  onUpdate([...stages])

  // --- Stage 1: Subagente Director ---
  patchStage('director', 'running', 'Analizando escaleta y tiempos…')
  const scenes = parseGuideToVideoScenes(guide).slice(0, 6)
  const aspectRatio = detectAspectRatio()
  const narrationLines = scenes
    .map((scene) => scene.audioOrText?.trim())
    .filter((line): line is string => Boolean(line))
  const fullNarration = narrationLines.length > 0
    ? narrationLines.join(' ')
    : `${guide.hook} ${guide.objective}`.trim()
  patchStage('director', 'done', `${scenes.length} escenas · formato ${aspectRatio}`)

  const registry = readProviderRegistry()
  const imageAssignment = resolveAssigned(registry, 'image')
  const voiceAssignment = resolveAssigned(registry, 'voice')

  // --- Stage 2: Subagente Visual (Imágenes) ---
  const generatedVisuals: Array<{ asset: MediaItem; title: string; duration: number }> = []
  if (!imageAssignment) {
    patchStage('visual', 'skipped', 'Sin modelo de imagen asignado en Preferencias')
  } else {
    patchStage('visual', 'running', `Generando 0/${scenes.length} con ${imageAssignment.model.name}…`)
    let visualErrors = 0
    for (let i = 0; i < scenes.length; i += 1) {
      if (signal?.aborted) break
      const scene = scenes[i]
      patchStage('visual', 'running', `Escena ${i + 1}/${scenes.length}: ${scene.title}…`)
      try {
        const res = await generateAIImage({
          profile: imageAssignment.profile,
          modelId: imageAssignment.model.id,
          prompt: buildSceneVisualPrompt(scene.prompt, guide),
          aspectRatio,
          signal,
        })
        const assetId = `local-ai-img-${crypto.randomUUID()}`
        const safeName = scene.title.slice(0, 28).replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || `escena-${i + 1}`
        const filename = `${safeName}.${res.extension}`
        const file = new File([res.blob], filename, { type: res.mimeType })
        await storeMediaFile(assetId, file)
        const sizeKb = Math.max(1, Math.round(res.blob.size / 1000))
        const asset: MediaItem = {
          id: assetId,
          title: `${scene.title} (IA)`,
          detail: `IMAGE · ${sizeKb} KB`,
          thumb: 'linear-gradient(135deg,#0ea5e9,#1e293b)',
          type: 'image',
          durationSeconds: scene.durationSeconds,
          status: 'ready',
        }
        useEditorStore.getState().addAssets([asset])
        generatedVisuals.push({ asset, title: scene.title, duration: scene.durationSeconds })
      } catch {
        visualErrors += 1
      }
    }
    if (generatedVisuals.length > 0) {
      patchStage(
        'visual',
        'done',
        `${generatedVisuals.length}/${scenes.length} imágenes creadas${visualErrors ? ` (${visualErrors} omitidas)` : ''}`,
      )
    } else {
      patchStage('visual', 'error', 'No se pudieron generar imágenes (revisa tu clave API)')
    }
  }

  // --- Stage 3: Subagente de Voz (TTS) ---
  if (signal?.aborted) {
    patchStage('voice', 'skipped', 'Cancelado por el usuario')
    patchStage('editor', 'skipped', 'Cancelado por el usuario')
    return {
      imagesCreated: generatedVisuals.length,
      audioCreated: false,
      clipsMounted: 0,
      markersAdded: 0,
      subtitlesAdded: false,
    }
  }
  let voiceAsset: MediaItem | null = null
  if (!voiceAssignment || !fullNarration) {
    patchStage('voice', 'skipped', 'Sin modelo de voz asignado en Preferencias')
  } else {
    patchStage('voice', 'running', `Sintetizando locución con ${voiceAssignment.model.name}…`)
    try {
      let blob: Blob
      let mimeType: string
      let ext: string
      if (voiceAssignment.profile.kind === 'gemini') {
        const res = await generateGeminiTTS({
          profile: voiceAssignment.profile,
          modelId: voiceAssignment.model.id,
          text: fullNarration,
          voiceName: 'Kore',
          signal,
        })
        blob = res.blob
        mimeType = res.mimeType
        ext = res.extension
      } else if (voiceAssignment.profile.kind === 'elevenlabs') {
        const encoded = await generateElevenLabsAudio({
          profile: voiceAssignment.profile,
          modelId: voiceAssignment.model.id,
          task: 'voice',
          text: fullNarration,
        })
        const binary = atob(encoded)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
        blob = new Blob([bytes], { type: 'audio/mpeg' })
        mimeType = 'audio/mpeg'
        ext = 'mp3'
      } else {
        throw new Error('Proveedor de voz no compatible.')
      }
      const assetId = `local-ai-voice-${crypto.randomUUID()}`
      const filename = `locucion-sparta-ai.${ext}`
      const file = new File([blob], filename, { type: mimeType })
      await storeMediaFile(assetId, file)
      const fallbackDuration = Math.max(4, Math.round(fullNarration.length / 14))
      const realDuration = await measureAudioDurationSeconds(blob, fallbackDuration)
      voiceAsset = {
        id: assetId,
        title: 'Locución Sparta AI',
        detail: `AUDIO · ${Math.max(1, Math.round(blob.size / 1000))} KB`,
        thumb: 'linear-gradient(135deg,#10b981,#064e3b)',
        type: 'audio',
        durationSeconds: realDuration,
        status: 'ready',
      }
      useEditorStore.getState().addAssets([voiceAsset])
      patchStage('voice', 'done', `Voz lista (${realDuration}s)`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al generar voz'
      patchStage('voice', 'error', msg.slice(0, 70))
    }
  }

  // --- Stage 4: Subagente Montador (Línea de tiempo) ---
  if (signal?.aborted) {
    patchStage('editor', 'skipped', 'Cancelado por el usuario')
    return {
      imagesCreated: generatedVisuals.length,
      audioCreated: Boolean(voiceAsset),
      clipsMounted: 0,
      markersAdded: 0,
      subtitlesAdded: false,
    }
  }
  patchStage('editor', 'running', 'Montando escenas, voz, marcadores y subtítulos…')
  const store = useEditorStore.getState()
  const totalVisualPlanned = generatedVisuals.reduce((acc, item) => acc + item.duration, 0)
  const syncScale =
    voiceAsset?.durationSeconds && totalVisualPlanned > 0
      ? voiceAsset.durationSeconds / totalVisualPlanned
      : 1
  let cursor = 0
  let clipsMounted = 0
  let markersAdded = 0

  store.runTransaction(() => {
    for (const item of generatedVisuals) {
      const syncedDuration = Math.max(1, Math.round(item.duration * syncScale * 10) / 10)
      const assetWithSyncedDur: MediaItem = { ...item.asset, durationSeconds: syncedDuration }
      const clipId = useEditorStore.getState().addMedia(assetWithSyncedDur, cursor)
      if (clipId) {
        clipsMounted += 1
      }
      useEditorStore.getState().addMarker(cursor, item.title)
      cursor += syncedDuration
      markersAdded += 1
    }

    if (voiceAsset) {
      const clipId = useEditorStore.getState().addMedia(voiceAsset, 0)
      if (clipId) {
        clipsMounted += 1
      }
    }
  })

  // Add synchronized dynamic Hormozi subtitles from scene narration lines
  let subtitlesAdded = false
  if (scenes.length > 0) {
    let subCursor = 0
    const cues = scenes.map((scene) => {
      const text = (scene.audioOrText || scene.title).trim()
      const entry = { start: subCursor, duration: scene.durationSeconds, text }
      subCursor += scene.durationSeconds
      return entry
    })
    const res = applyAIOperations([
      {
        type: 'generate_subtitles',
        presetId: 'hormozi-karaoke',
        entries: cues,
      },
    ])
    subtitlesAdded = res.applied > 0
  }

  store.setPlayhead(0)
  patchStage(
    'editor',
    'done',
    `${clipsMounted} clips · ${markersAdded} marcadores${subtitlesAdded ? ' · subtítulos Pro' : ''}`,
  )

  return {
    imagesCreated: generatedVisuals.length,
    audioCreated: Boolean(voiceAsset),
    clipsMounted,
    markersAdded,
    subtitlesAdded,
  }
}
