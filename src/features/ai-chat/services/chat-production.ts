import { invoke, isTauri } from '@tauri-apps/api/core'
import { useEditorStore } from '../../editor/editor-store'
import type { MediaItem } from '../../editor/model'
import type { AIVideoGuide } from '../../editor/services/ai-operations'
import { applyAIOperations } from '../../editor/services/ai-operations'
import {
  isQuotaOrModelUnavailableError,
  readProviderRegistry,
  resolveFallbackCandidates,
  type AITask,
  type ProviderRegistry,
} from '../../editor/services/ai-provider-registry'
import { generateElevenLabsAudio, generateGeminiTTS } from '../../editor/services/audio-generation'
import { generateAIImage, type ImageAspectRatio } from '../../editor/services/image-generation'
import { storeMediaFile } from '../../editor/services/media-storage'
import { parseGuideToVideoScenes } from '../../editor/services/video-generation'
import type { AgentEvent, SceneSummary } from '../events'
import type { ImageItemRef, ProductionOptions, ScriptPartData } from '../types'

/**
 * Proportionally scales each scene's duration so the total matches the real
 * generated voiceover duration (never leaving trailing silence or cutting audio).
 */
export function computeSyncedSceneDurations(
  scenes: SceneSummary[],
  targetTotalSeconds?: number,
): number[] {
  const base = scenes.map((s) => Math.max(1, s.duration_ms / 1000))
  const baseSum = base.reduce((acc, v) => acc + v, 0)
  if (!targetTotalSeconds || targetTotalSeconds <= 0 || baseSum <= 0) {
    return base
  }
  const ratio = targetTotalSeconds / baseSum
  // Keep each scene at least 0.8s while summing cleanly to targetTotalSeconds
  const scaled = base.map((d) => Math.max(0.8, Math.round(d * ratio * 100) / 100))
  const scaledSum = scaled.reduce((acc, v) => acc + v, 0)
  if (scaled.length > 0 && Math.abs(scaledSum - targetTotalSeconds) > 0.01) {
    scaled[scaled.length - 1] = Math.max(0.8, Math.round((scaled[scaled.length - 1] + (targetTotalSeconds - scaledSum)) * 100) / 100)
  }
  return scaled
}

interface DiskImageAssetResult {
  assetId: string
  fullPath: string
  thumbPath: string
  width: number
  height: number
  mimeType: string
  sizeBytes: number
}

interface DiskAudioAssetResult {
  assetId: string
  audioPath: string
  durationMs: number
  peaks: number[]
  mimeType: string
  sizeBytes: number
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

export function guideToScriptPart(guide: AIVideoGuide, scriptId = `script-${crypto.randomUUID()}`): ScriptPartData {
  const parsed = parseGuideToVideoScenes(guide)
  const scenes: SceneSummary[] = parsed.map((scene, index) => ({
    scene_id: `scene-${index + 1}`,
    index,
    title: scene.title,
    duration_ms: Math.max(1000, Math.round(scene.durationSeconds * 1000)),
    visual_prompt: scene.prompt,
    narration: scene.audioOrText || '',
  }))
  return {
    id: `part:${scriptId}`,
    type: 'script',
    scriptId,
    scenes,
  }
}

/**
 * Generates a single scene image and returns a lightweight disk/asset reference
 * (never base64 in the chat store).
 */
export async function generateSceneImageAsset(input: {
  scene: SceneSummary
  objective?: string
  referenceImagePaths?: string[]
  signal?: AbortSignal
}): Promise<{ item: ImageItemRef; mediaItem: MediaItem }> {
  const registry = readProviderRegistry()
  const primary = resolveAssigned(registry, 'image')
  if (!primary) {
    throw new Error('Asigna un modelo de imagen en Preferencias → IA y Proveedores.')
  }

  const primaryKey = `${primary.profile.id}::${primary.model.id}`
  const candidates = [
    primary,
    ...resolveFallbackCandidates(registry, 'image', primaryKey, 1).map(({ profile, model }) => ({ profile, model })),
  ]

  const aspectRatio = detectAspectRatio()
  const prompt = input.objective
    ? `${input.scene.visual_prompt}. Style: ${input.objective}. Crisp framing, cohesive series look.`
    : input.scene.visual_prompt

  let lastError: unknown = null
  for (let i = 0; i < candidates.length; i += 1) {
    const assignment = candidates[i]
    try {
      if (isTauri()) {
        const disk = await invoke<DiskImageAssetResult>('generate_ai_image_asset', {
          request: {
            profileId: assignment.profile.id,
            kind: assignment.profile.kind,
            baseUrl: assignment.profile.baseUrl,
            modelId: assignment.model.id,
            prompt,
            aspectRatio,
          },
          sceneId: input.scene.scene_id,
          referenceImagePaths:
            input.referenceImagePaths && input.referenceImagePaths.length > 0
              ? input.referenceImagePaths
              : undefined,
        })

        const sizeKb = Math.max(1, Math.round(disk.sizeBytes / 1000))
        const mediaItem: MediaItem = {
          id: disk.assetId,
          title: `${input.scene.title} (IA)`,
          detail: `IMAGE · ${sizeKb} KB`,
          thumb: 'linear-gradient(135deg,#0ea5e9,#1e293b)',
          type: 'image',
          durationSeconds: Math.max(1, input.scene.duration_ms / 1000),
          status: 'ready',
          width: disk.width,
          height: disk.height,
          sourcePath: disk.fullPath,
        }
        return {
          item: {
            sceneId: input.scene.scene_id,
            label: input.scene.title,
            status: 'ready',
            assetId: disk.assetId,
            thumbPath: disk.thumbPath,
            fullPath: disk.fullPath,
            w: disk.width,
            h: disk.height,
          },
          mediaItem,
        }
      }

      const res = await generateAIImage({
        profile: assignment.profile,
        modelId: assignment.model.id,
        prompt,
        aspectRatio,
        signal: input.signal,
      })
      const assetId = `local-ai-img-${crypto.randomUUID()}`
      const file = new File([res.blob], `${input.scene.scene_id}.${res.extension}`, { type: res.mimeType })
      await storeMediaFile(assetId, file)
      const objectUrl = URL.createObjectURL(res.blob)
      const sizeKb = Math.max(1, Math.round(res.blob.size / 1000))
      const [w, h] = aspectRatio === '9:16' ? [1080, 1920] : aspectRatio === '1:1' ? [1080, 1080] : [1920, 1080]

      const mediaItem: MediaItem = {
        id: assetId,
        title: `${input.scene.title} (IA)`,
        detail: `IMAGE · ${sizeKb} KB`,
        thumb: 'linear-gradient(135deg,#0ea5e9,#1e293b)',
        type: 'image',
        durationSeconds: Math.max(1, input.scene.duration_ms / 1000),
        status: 'ready',
        width: w,
        height: h,
      }
      return {
        item: {
          sceneId: input.scene.scene_id,
          label: input.scene.title,
          status: 'ready',
          assetId,
          thumbPath: objectUrl,
          fullPath: objectUrl,
          w,
          h,
        },
        mediaItem,
      }
    } catch (reason) {
      lastError = reason
      if (i < candidates.length - 1 && isQuotaOrModelUnavailableError(reason)) {
        continue
      }
      throw reason
    }
  }

  const errText =
    lastError instanceof Error
      ? lastError.message
      : typeof lastError === 'string' && lastError.trim()
        ? lastError.trim()
        : 'No se pudo generar la imagen de la escena.'
  throw new Error(errText)
}

/**
 * Runs the full script -> scene images -> voiceover -> timeline diff pipeline
 * while emitting real `AgentEvent`s directly into the chat store.
 */
export async function runChatProductionPipeline(input: {
  runId: string
  scenes: SceneSummary[]
  objective?: string
  options?: Partial<ProductionOptions>
  onEvent: (event: AgentEvent) => void
  signal?: AbortSignal
}): Promise<{ imagesCreated: number; audioCreated: boolean; clipsAdded: number }> {
  const { runId, scenes, objective, onEvent, signal } = input
  const opts: ProductionOptions = {
    generateImages: input.options?.generateImages ?? true,
    generateVoice: input.options?.generateVoice ?? true,
    voiceName: input.options?.voiceName || 'Kore',
    generateSubtitles: input.options?.generateSubtitles ?? true,
    generateMusic: input.options?.generateMusic ?? false,
  }
  const targetScenes = scenes.slice(0, 8)
  const registry = readProviderRegistry()
  const voiceAssignment = resolveAssigned(registry, 'voice')
  const musicAssignment = resolveAssigned(registry, 'audio')

  onEvent({ type: 'run_started', run_id: runId })

  // 1. Images scene by scene with visual consistency (scene 1 -> reference for scenes 2..N)
  //    and quota circuit-breaker so we don't fire doomed calls after a billing/quota error.
  const seq = useEditorStore.getState().sequence
  const targetW = seq.height > seq.width ? 1080 : Math.abs(seq.width - seq.height) <= 32 ? 1080 : 1920
  const targetH = seq.height > seq.width ? 1920 : Math.abs(seq.width - seq.height) <= 32 ? 1080 : 1080

  const generatedVisuals: Array<{ mediaItem: MediaItem; scene: SceneSummary; sceneIndex: number }> = []
  let consistencyRefPath: string | undefined
  let quotaTrippedError: string | null = null

  if (opts.generateImages) {
    for (let idx = 0; idx < targetScenes.length; idx += 1) {
      const scene = targetScenes[idx]
      if (signal?.aborted) break
      onEvent({
        type: 'image_started',
        run_id: runId,
        scene_id: scene.scene_id,
        label: scene.title,
        w: targetW,
        h: targetH,
      })
      if (quotaTrippedError) {
        onEvent({
          type: 'image_failed',
          run_id: runId,
          scene_id: scene.scene_id,
          error: quotaTrippedError,
        })
        continue
      }
      try {
        const { item, mediaItem } = await generateSceneImageAsset({
          scene,
          objective,
          referenceImagePaths: consistencyRefPath ? [consistencyRefPath] : undefined,
          signal,
        })
        if (!consistencyRefPath && item.fullPath && !/^(?:blob:|data:|https?:)/i.test(item.fullPath)) {
          consistencyRefPath = item.fullPath
        }
        useEditorStore.getState().addAssets([mediaItem])
        generatedVisuals.push({ mediaItem, scene, sceneIndex: idx })
        onEvent({
          type: 'image_ready',
          run_id: runId,
          scene_id: scene.scene_id,
          asset_id: item.assetId ?? mediaItem.id,
          thumb_path: item.thumbPath ?? '',
          w: item.w ?? targetW,
          h: item.h ?? targetH,
        })
      } catch (reason) {
        const raw =
          reason instanceof Error
            ? reason.message
            : typeof reason === 'string' && reason.trim()
              ? reason.trim()
              : String(reason)
        const isQuota = isQuotaOrModelUnavailableError(reason)
        const shortErr = isQuota
          ? 'Cuota agotada o facturación requerida'
          : raw.slice(0, 90)
        if (isQuota) {
          quotaTrippedError = shortErr
        }
        onEvent({
          type: 'image_failed',
          run_id: runId,
          scene_id: scene.scene_id,
          error: shortErr,
        })
      }
    }
  }

  // 2. Voiceover (TTS) with user-selected voiceName
  let voiceAsset: MediaItem | null = null
  let voiceDurationSec: number | undefined
  const fullNarration = targetScenes
    .map((s) => s.narration.trim())
    .filter(Boolean)
    .join(' ')

  if (opts.generateVoice && !signal?.aborted && voiceAssignment && fullNarration) {
    try {
      if (isTauri() && (voiceAssignment.profile.kind === 'gemini' || voiceAssignment.profile.kind === 'elevenlabs')) {
        const diskAudio = await invoke<DiskAudioAssetResult>('generate_tts_asset', {
          request: {
            providerKind: voiceAssignment.profile.kind,
            profileId: voiceAssignment.profile.id,
            baseUrl: voiceAssignment.profile.baseUrl,
            modelId: voiceAssignment.model.id,
            text: fullNarration,
            voiceName: opts.voiceName,
          },
        })
        voiceDurationSec = Math.max(1, diskAudio.durationMs / 1000)
        voiceAsset = {
          id: diskAudio.assetId,
          title: 'Locución Sparta AI',
          detail: `AUDIO · ${Math.max(1, Math.round(diskAudio.sizeBytes / 1000))} KB`,
          thumb: 'linear-gradient(135deg,#10b981,#064e3b)',
          type: 'audio',
          durationSeconds: Math.max(1, Math.round(voiceDurationSec)),
          status: 'ready',
          sourcePath: diskAudio.audioPath,
        }
        useEditorStore.getState().addAssets([voiceAsset])
        onEvent({
          type: 'audio_ready',
          run_id: runId,
          asset_id: diskAudio.assetId,
          duration_ms: diskAudio.durationMs,
          waveform_path: diskAudio.audioPath,
          peaks: diskAudio.peaks,
          label: `Narración (${opts.voiceName}) · ${voiceAssignment.model.name}`,
        })
      } else {
        let blob: Blob
        let mimeType: string
        let ext: string
        if (voiceAssignment.profile.kind === 'gemini') {
          const res = await generateGeminiTTS({
            profile: voiceAssignment.profile,
            modelId: voiceAssignment.model.id,
            text: fullNarration,
            voiceName: opts.voiceName,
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
        const file = new File([blob], `locucion-sparta-ai.${ext}`, { type: mimeType })
        await storeMediaFile(assetId, file)
        const durationSec = Math.max(3, Math.round(fullNarration.length / 14))
        voiceDurationSec = durationSec
        const audioUrl = URL.createObjectURL(blob)
        voiceAsset = {
          id: assetId,
          title: 'Locución Sparta AI',
          detail: `AUDIO · ${Math.max(1, Math.round(blob.size / 1000))} KB`,
          thumb: 'linear-gradient(135deg,#10b981,#064e3b)',
          type: 'audio',
          durationSeconds: durationSec,
          status: 'ready',
        }
        useEditorStore.getState().addAssets([voiceAsset])
        onEvent({
          type: 'audio_ready',
          run_id: runId,
          asset_id: assetId,
          duration_ms: durationSec * 1000,
          waveform_path: audioUrl,
          label: `Narración (${opts.voiceName}) · ${voiceAssignment.model.name}`,
        })
      }
    } catch {
      /* continue mounting visuals even if voice fails */
    }
  }

  // 2b. Optional background music (ElevenLabs SFX/music when assigned)
  let musicAsset: MediaItem | null = null
  if (opts.generateMusic && !signal?.aborted && musicAssignment && musicAssignment.profile.kind === 'elevenlabs') {
    try {
      const musicPrompt = objective
        ? `Subtle modern background music loop for short video: ${objective}`
        : 'Subtle modern minimal background music loop for short social video'
      const encoded = await generateElevenLabsAudio({
        profile: musicAssignment.profile,
        modelId: musicAssignment.model.id,
        task: 'audio',
        text: musicPrompt,
        durationSeconds: Math.min(22, Math.max(5, Math.round(voiceDurationSec ?? 15))),
      })
      const binary = atob(encoded)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
      const blob = new Blob([bytes], { type: 'audio/mpeg' })
      const assetId = `local-ai-music-${crypto.randomUUID()}`
      const file = new File([blob], 'musica-fondo-sparta.mp3', { type: 'audio/mpeg' })
      await storeMediaFile(assetId, file)
      const dur = Math.min(22, Math.max(5, Math.round(voiceDurationSec ?? 15)))
      musicAsset = {
        id: assetId,
        title: 'Música de fondo (IA)',
        detail: `AUDIO · ${Math.max(1, Math.round(blob.size / 1000))} KB`,
        thumb: 'linear-gradient(135deg,#8b5cf6,#312e81)',
        type: 'audio',
        durationSeconds: dur,
        status: 'ready',
      }
      useEditorStore.getState().addAssets([musicAsset])
    } catch {
      /* music is optional; continue */
    }
  }

  // 3. Mount to timeline synced proportionally to real voiceover duration
  const syncedDurations = computeSyncedSceneDurations(targetScenes, voiceDurationSec)
  let clipsAdded = 0
  if (!signal?.aborted && (generatedVisuals.length > 0 || voiceAsset || musicAsset || opts.generateSubtitles)) {
    const editorStore = useEditorStore.getState()
    let cursor = 0
    editorStore.runTransaction(() => {
      for (const { mediaItem, scene, sceneIndex } of generatedVisuals) {
        const dur = syncedDurations[sceneIndex] ?? Math.max(1, scene.duration_ms / 1000)
        const syncedMedia: MediaItem = { ...mediaItem, durationSeconds: dur }
        const clipId = useEditorStore.getState().addMedia(syncedMedia, cursor)
        if (clipId) clipsAdded += 1
        useEditorStore.getState().addMarker(cursor, scene.title)
        cursor += dur
      }
      if (voiceAsset) {
        const clipId = useEditorStore.getState().addMedia(voiceAsset, 0)
        if (clipId) clipsAdded += 1
      }
      if (musicAsset) {
        const clipId = useEditorStore.getState().addMedia(musicAsset, 0)
        if (clipId) {
          clipsAdded += 1
          useEditorStore.getState().updateClip(clipId, { volume: 0.25 })
        }
      }
    })

    if (opts.generateSubtitles && targetScenes.length > 0) {
      let subCursor = 0
      const entries = targetScenes.map((scene, idx) => {
        const dur = syncedDurations[idx] ?? Math.max(1, scene.duration_ms / 1000)
        const entry = { start: subCursor, duration: dur, text: (scene.narration || scene.title).trim() }
        subCursor += dur
        return entry
      })
      applyAIOperations([{ type: 'generate_subtitles', presetId: 'hormozi-karaoke', entries }])
    }

    editorStore.setPlayhead(0)
    if (clipsAdded > 0) {
      onEvent({
        type: 'timeline_diff',
        run_id: runId,
        checkpoint_id: `cp-${runId.slice(-6)}`,
        added: clipsAdded,
        removed: 0,
        changed: 0,
      })
    }
  }

  onEvent({
    type: 'run_finished',
    run_id: runId,
    finish_reason: signal?.aborted ? 'cancelled' : 'stop',
    usage: { input_tokens: 0, output_tokens: 0, ms_to_first_token: 0 },
  })

  return {
    imagesCreated: generatedVisuals.length,
    audioCreated: Boolean(voiceAsset),
    clipsAdded,
  }
}
