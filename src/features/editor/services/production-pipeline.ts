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
          prompt: `${scene.prompt}. Style: ${guide.objective}. High quality cinematic frame, crisp lighting, cohesive visual style.`,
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
          type: 'image',
          durationSeconds: scene.durationSeconds,
          status: 'ready',
          mimeType: res.mimeType,
          fileSize: res.blob.size,
        }
        useEditorStore.getState().addAsset(asset)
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
      const estDuration = Math.max(4, Math.round(fullNarration.length / 14))
      voiceAsset = {
        id: assetId,
        title: 'Locución Sparta AI',
        detail: `AUDIO · ${Math.max(1, Math.round(blob.size / 1000))} KB`,
        type: 'audio',
        durationSeconds: estDuration,
        status: 'ready',
        mimeType,
        fileSize: blob.size,
      }
      useEditorStore.getState().addAsset(voiceAsset)
      patchStage('voice', 'done', `Voz lista (${estDuration}s)`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al generar voz'
      patchStage('voice', 'error', msg.slice(0, 70))
    }
  }

  // --- Stage 4: Subagente Montador (Línea de tiempo) ---
  patchStage('editor', 'running', 'Montando escenas, voz, marcadores y subtítulos…')
  const store = useEditorStore.getState()
  let cursor = 0
  let clipsMounted = 0
  let markersAdded = 0

  for (const item of generatedVisuals) {
    store.addClip('video', {
      title: item.title,
      start: cursor,
      duration: item.duration,
      color: '#0ea5e9',
      thumbnail: item.asset.title,
      sourceAssetId: item.asset.id,
      kind: 'video',
    })
    store.addMarker(cursor, item.title)
    cursor += item.duration
    clipsMounted += 1
    markersAdded += 1
  }

  if (voiceAsset) {
    store.addClip('audio', {
      title: voiceAsset.title,
      start: 0,
      duration: voiceAsset.durationSeconds ?? Math.max(6, cursor),
      color: '#10b981',
      sourceAssetId: voiceAsset.id,
      kind: 'audio',
    })
    clipsMounted += 1
  }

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
        type: 'generate_pro_subtitles',
        presetId: 'hormozi-karaoke',
        cues,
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
