import { z } from 'zod'
import { useEditorStore } from '../editor-store'
import { t } from '../../../shared/i18n/locale'

export const aiOperationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('add_marker'),
    time: z.number().nonnegative(),
    label: z.string().min(1),
  }),
  z.object({
    type: z.literal('split_clip'),
    clipId: z.string(),
    time: z.number().positive(),
  }),
  z.object({
    type: z.literal('delete_clip'),
    clipId: z.string(),
  }),
  z.object({
    type: z.literal('move_clip'),
    clipId: z.string(),
    start: z.number().nonnegative(),
    duration: z.number().positive().optional(),
  }),
  z.object({
    type: z.literal('set_clip_volume'),
    clipId: z.string(),
    volume: z.number().min(0).max(200),
  }),
  z.object({
    type: z.literal('set_clip_opacity'),
    clipId: z.string(),
    opacity: z.number().min(0).max(100),
  }),
  z.object({
    type: z.literal('add_track'),
    kind: z.enum(['video', 'audio']),
  }),
  z.object({
    type: z.literal('set_clip_fades'),
    clipId: z.string(),
    fadeIn: z.number().min(0).max(10).optional(),
    fadeOut: z.number().min(0).max(10).optional(),
  }),
  z.object({
    type: z.literal('set_clip_transform'),
    clipId: z.string(),
    x: z.number().optional(),
    y: z.number().optional(),
    scaleX: z.number().min(5).max(500).optional(),
    scaleY: z.number().min(5).max(500).optional(),
    rotation: z.number().min(-360).max(360).optional(),
  }),
  z.object({
    type: z.literal('set_clip_blend'),
    clipId: z.string(),
    blendMode: z.enum(['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'soft-light', 'add']),
  }),
  z.object({
    type: z.literal('duplicate_clip'),
    clipId: z.string(),
  }),
  z.object({
    type: z.literal('pack_clips'),
    trackId: z.string().optional(),
  }),
  z.object({
    type: z.literal('set_sequence'),
    width: z.number().int().min(128).max(7680),
    height: z.number().int().min(128).max(7680),
    frameRate: z.number().int().min(12).max(120),
  }),
  z.object({
    type: z.literal('add_text_clip'),
    text: z.string().min(1),
    start: z.number().nonnegative(),
    duration: z.number().positive().optional(),
    presetId: z.string().optional(),
  }),
  z.object({
    type: z.literal('generate_subtitles'),
    presetId: z.string().optional(),
    entries: z
      .array(
        z.object({
          text: z.string().min(1),
          start: z.number().nonnegative(),
          duration: z.number().positive(),
        }),
      )
      .min(1),
  }),
])

export type AIOperation = z.infer<typeof aiOperationSchema>

export const aiVideoGuideSceneSchema = z.object({
  timeRange: z.string().min(1),
  title: z.string().min(1),
  visual: z.string().min(1),
  audioOrText: z.string().optional(),
})

export const aiVideoGuideSchema = z.object({
  objective: z.string().min(1),
  format: z.string().optional(),
  estimatedDuration: z.string().optional(),
  hook: z.string().optional(),
  scenes: z.array(aiVideoGuideSceneSchema).optional(),
  checklist: z.array(z.string().min(1)).optional(),
})

export type AIVideoGuide = z.infer<typeof aiVideoGuideSchema>

export const aiProposalSchema = z.object({
  title: z.string(),
  summary: z.string(),
  guide: aiVideoGuideSchema.optional(),
  operations: z.array(aiOperationSchema).min(1),
})

export type AIProposal = z.infer<typeof aiProposalSchema>

function collectJsonCandidates(text: string): string[] {
  const jsonBlocks = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/gi)
  const candidates: string[] = []
  if (jsonBlocks) {
    for (const block of jsonBlocks) {
      const match = block.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
      if (match?.[1]) candidates.push(match[1])
    }
  }
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1))
  }
  return candidates
}

export function parseToolCallProposal(
  toolCalls?: { name: string; arguments: unknown }[],
): AIProposal | null {
  if (!toolCalls?.length) return null
  for (const call of toolCalls) {
    if (call.name !== 'propose_timeline_edits') continue
    const valid = aiProposalSchema.safeParse(call.arguments)
    if (valid.success) return valid.data
  }
  return null
}

/**
 * Parses markdown code blocks with ```json or plain json looking for a structured proposal.
 */
export function extractAIProposal(text: string): AIProposal | null {
  for (const raw of collectJsonCandidates(text)) {
    try {
      const parsed = JSON.parse(raw)
      const valid = aiProposalSchema.safeParse(parsed)
      if (valid.success) return valid.data
    } catch {
      continue
    }
  }
  return null
}

/**
 * Extracts a pre-video creation guide even if the AI response has no timeline operations yet.
 */
export function extractAIVideoGuide(text: string): AIVideoGuide | null {
  for (const raw of collectJsonCandidates(text)) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const candidate = 'guide' in parsed ? (parsed as { guide?: unknown }).guide : parsed
        const valid = aiVideoGuideSchema.safeParse(candidate)
        if (valid.success) return valid.data
      }
    } catch {
      continue
    }
  }
  return null
}

const DESTRUCTIVE_OP_TYPES: ReadonlySet<AIOperation['type']> = new Set([
  'delete_clip',
  'pack_clips',
  'set_sequence',
])

export function getDestructiveOperations(operations: AIOperation[]): AIOperation[] {
  return operations.filter((op) => DESTRUCTIVE_OP_TYPES.has(op.type))
}

/**
 * Applies a list of validated AI operations onto the editor store as a single undoable transaction.
 */
export function applyAIOperations(operations: AIOperation[]): { applied: number; failed: number } {
  const store = useEditorStore.getState()
  return store.runTransaction(() => {
    let applied = 0
    let failed = 0

    for (const op of operations) {
      const currentStore = useEditorStore.getState()
      try {
        switch (op.type) {
          case 'add_marker': {
            currentStore.addMarker(op.time, op.label)
            applied += 1
            break
          }
          case 'split_clip': {
            const track = currentStore.tracks.find((trk) => trk.clips.some((c) => c.id === op.clipId))
            const clip = track?.clips.find((c) => c.id === op.clipId)
            if (clip && op.time > clip.start && op.time < clip.start + clip.duration) {
              currentStore.splitClip(op.clipId, op.time)
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'delete_clip': {
            const exists = currentStore.tracks.some((trk) => trk.clips.some((c) => c.id === op.clipId))
            if (exists) {
              currentStore.deleteClip(op.clipId)
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'move_clip': {
            const exists = currentStore.tracks.some((trk) => trk.clips.some((c) => c.id === op.clipId))
            if (exists) {
              currentStore.moveClip(op.clipId, op.start, op.duration)
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'set_clip_volume': {
            const exists = currentStore.tracks.some((trk) => trk.clips.some((c) => c.id === op.clipId))
            if (exists) {
              currentStore.updateClip(op.clipId, { volume: op.volume })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'set_clip_opacity': {
            const exists = currentStore.tracks.some((trk) => trk.clips.some((c) => c.id === op.clipId))
            if (exists) {
              currentStore.updateClip(op.clipId, { opacity: op.opacity })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'add_track': {
            currentStore.addTrack(op.kind)
            applied += 1
            break
          }
          case 'set_clip_fades': {
            const exists = currentStore.tracks.some((trk) => trk.clips.some((c) => c.id === op.clipId))
            if (exists) {
              currentStore.updateClip(op.clipId, {
                ...(op.fadeIn !== undefined ? { fadeIn: op.fadeIn } : {}),
                ...(op.fadeOut !== undefined ? { fadeOut: op.fadeOut } : {}),
              })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'set_clip_transform': {
            const clip = currentStore.tracks.flatMap((trk) => trk.clips).find((c) => c.id === op.clipId)
            if (clip) {
              const current = clip.transform ?? { x: currentStore.sequence.width / 2, y: currentStore.sequence.height / 2, scaleX: 100, scaleY: 100, rotation: 0 }
              currentStore.updateClip(op.clipId, {
                transform: {
                  x: op.x ?? current.x,
                  y: op.y ?? current.y,
                  scaleX: op.scaleX ?? current.scaleX,
                  scaleY: op.scaleY ?? current.scaleY,
                  rotation: op.rotation ?? current.rotation,
                },
              })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'set_clip_blend': {
            const exists = currentStore.tracks.some((trk) => trk.clips.some((c) => c.id === op.clipId))
            if (exists) {
              currentStore.updateClip(op.clipId, { blendMode: op.blendMode })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'duplicate_clip': {
            const newId = currentStore.duplicateClip(op.clipId)
            if (newId) applied += 1
            else failed += 1
            break
          }
          case 'pack_clips': {
            currentStore.ripplePackTrack(op.trackId)
            applied += 1
            break
          }
          case 'set_sequence': {
            currentStore.setSequence({ width: op.width, height: op.height, frameRate: op.frameRate })
            applied += 1
            break
          }
          case 'add_text_clip': {
            const id = currentStore.addTextClip({
              text: op.text,
              at: op.start,
              duration: op.duration,
              presetId: op.presetId ?? 'hormozi-karaoke',
            })
            if (id) applied += 1
            else failed += 1
            break
          }
          case 'generate_subtitles': {
            const count = currentStore.addSubtitleSequence(
              op.entries.map((entry) => ({
                text: entry.text,
                start: entry.start,
                duration: entry.duration,
                presetId: op.presetId ?? 'hormozi-karaoke',
              })),
            )
            if (count > 0) applied += 1
            else failed += 1
            break
          }
        }
      } catch {
        failed += 1
      }
    }

    return { applied, failed }
  })
}

export function formatOperationLabel(op: AIOperation): string {
  switch (op.type) {
    case 'add_marker': return `${t('Añadir marcador', 'Add marker')} "${op.label}" (${op.time}s)`
    case 'split_clip': return `${t('Cortar clip', 'Split clip')} [${op.clipId}] en ${op.time}s`
    case 'delete_clip': return `${t('Eliminar clip', 'Delete clip')} [${op.clipId}]`
    case 'move_clip': return `${t('Mover clip', 'Move clip')} [${op.clipId}] a ${op.start}s`
    case 'set_clip_volume': return `${t('Volumen de clip', 'Clip volume')} [${op.clipId}] = ${op.volume}%`
    case 'set_clip_opacity': return `${t('Opacidad de clip', 'Clip opacity')} [${op.clipId}] = ${op.opacity}%`
    case 'add_track': return `${t('Añadir pista de', 'Add track')} ${op.kind === 'video' ? t('video', 'video') : t('audio', 'audio')}`
    case 'set_clip_fades': return `${t('Fundidos de clip', 'Clip fades')} [${op.clipId}] (${op.fadeIn ?? 0}s / ${op.fadeOut ?? 0}s)`
    case 'set_clip_transform': return `${t('Transformar clip', 'Transform clip')} [${op.clipId}]`
    case 'set_clip_blend': return `${t('Mezcla de clip', 'Clip blend')} [${op.clipId}] = ${op.blendMode}`
    case 'duplicate_clip': return `${t('Duplicar clip', 'Duplicate clip')} [${op.clipId}]`
    case 'pack_clips': return `${t('Empaquetar clips sin huecos', 'Pack clips without gaps')}`
    case 'set_sequence': return `${t('Ajustar secuencia', 'Set sequence')} ${op.width}×${op.height} (${op.frameRate} fps)`
    case 'add_text_clip': return `${t('Añadir texto animado', 'Add animated text')} "${op.text}" (${op.start}s)`
    case 'generate_subtitles': return `${t('Generar secuencia de subtítulos Pro', 'Generate Pro subtitle sequence')} (${op.entries.length} ${t('bloques', 'blocks')})`
  }
}
