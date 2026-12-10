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
  z.object({
    type: z.literal('ripple_trim'),
    clipId: z.string(),
    edge: z.enum(['start', 'end']),
    delta: z.number(),
  }),
  z.object({
    type: z.literal('set_clip_speed'),
    clipId: z.string(),
    speed: z.number().min(0.1).max(8),
    preservePitch: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('add_adjustment_layer'),
    start: z.number().nonnegative().optional(),
    duration: z.number().positive().optional(),
  }),
  z.object({
    type: z.literal('set_clip_effect'),
    clipId: z.string(),
    effectId: z.string().min(1),
    enabled: z.boolean().optional(),
    intensity: z.number().min(0).max(200).optional(),
    params: z.record(z.string(), z.number()).optional(),
  }),
  z.object({
    type: z.literal('remove_clip_effect'),
    clipId: z.string(),
    effectId: z.string().min(1),
  }),
  z.object({
    type: z.literal('set_clip_crop'),
    clipId: z.string(),
    l: z.number().min(0).max(90).optional(),
    t: z.number().min(0).max(90).optional(),
    r: z.number().min(0).max(90).optional(),
    b: z.number().min(0).max(90).optional(),
  }),
  z.object({
    type: z.literal('freeze_frame'),
    clipId: z.string(),
    time: z.number().nonnegative().optional(),
    duration: z.number().positive().optional(),
  }),
  z.object({
    type: z.literal('auto_balance_audio'),
  }),
  z.object({
    type: z.literal('auto_scene_markers'),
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

function normalizeGuideCandidate(raw: unknown): AIVideoGuide | null {
  if (!raw || typeof raw !== 'object') return null
  const direct = aiVideoGuideSchema.safeParse(raw)
  if (direct.success) return direct.data

  const obj = raw as Record<string, unknown>
  const objective = String(obj.objective ?? obj.objetivo ?? obj.title ?? obj.titulo ?? '').trim()
  const format = typeof (obj.format ?? obj.formato) === 'string' ? String(obj.format ?? obj.formato) : undefined
  const estimatedDuration =
    typeof (obj.estimatedDuration ?? obj.duracion ?? obj.duracionEstimada ?? obj.duration) === 'string'
      ? String(obj.estimatedDuration ?? obj.duracion ?? obj.duracionEstimada ?? obj.duration)
      : undefined
  const hook = typeof (obj.hook ?? obj.gancho) === 'string' ? String(obj.hook ?? obj.gancho) : undefined
  const rawScenes = Array.isArray(obj.scenes) ? obj.scenes : Array.isArray(obj.escenas) ? obj.escenas : []
  const scenes = rawScenes
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null
      const s = item as Record<string, unknown>
      const title = String(s.title ?? s.titulo ?? `Escena ${idx + 1}`).trim()
      const visual = String(
        s.visual ?? s.descripcionVisual ?? s.descripcion_visual ?? s.prompt ?? s.promptVisual ?? '',
      ).trim()
      if (!visual) return null
      const timeRange = String(
        s.timeRange ?? s.tiempo ?? s.rangoTiempo ?? s.duracion ?? `${idx * 5}s-${(idx + 1) * 5}s`,
      ).trim()
      const audioOrText = String(
        s.audioOrText ?? s.narracion ?? s.locucion ?? s.voz ?? s.texto ?? '',
      ).trim()
      return {
        timeRange,
        title,
        visual,
        ...(audioOrText ? { audioOrText } : {}),
      }
    })
    .filter((s): s is NonNullable<typeof s> => s !== null)

  const rawChecklist = Array.isArray(obj.checklist)
    ? obj.checklist
    : Array.isArray(obj.pasos)
      ? obj.pasos
      : []
  const checklist = rawChecklist.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)

  if (!objective && scenes.length === 0) return null
  return {
    objective: objective || 'Guion de video',
    ...(format ? { format } : {}),
    ...(estimatedDuration ? { estimatedDuration } : {}),
    ...(hook ? { hook } : {}),
    ...(scenes.length > 0 ? { scenes } : {}),
    ...(checklist.length > 0 ? { checklist } : {}),
  }
}

/**
 * Fallback parser that extracts a structured `AIVideoGuide` when the LLM outputs
 * scenes in Markdown prose (e.g. `#### Escena 1 (0:00 - 0:05) | ...` with
 * `**Descripción Visual:**` and `**Locución:**`) instead of a JSON block.
 */
function extractMarkdownVideoGuide(text: string): AIVideoGuide | null {
  const sceneHeadingRe =
    /^\s*(?:#{1,6}\s*|\*{1,2})?(?:escena|scene)\s*(\d+)\s*(?:\(([^)]+)\))?\s*(?:[|:–—-]\s*(.+?))?\*{0,2}\s*$/gim
  const matches = Array.from(text.matchAll(sceneHeadingRe))
  if (matches.length === 0) return null

  const scenes: NonNullable<AIVideoGuide['scenes']> = []
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i]
    const startIdx = (m.index ?? 0) + m[0].length
    const nextIdx = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length
    const chunk = text.slice(startIdx, nextIdx).split(/^\s*(?:#{1,6}\s*|---+\s*$|\*\*(?:Checklist|Propuesta))/im)[0] ?? ''

    const cleanInline = (val: string) =>
      val
        .replace(/^\*+|\*+$/g, '')
        .replace(/^`+|`+$/g, '')
        .replace(/^[“"']|[”"']$/g, '')
        .trim()

    const explicitTitle = chunk.match(/\*{0,2}(?:t[íi]tulo(?:\s+\w+)?|title)\*{0,2}\s*:\s*\*{0,2}([^\n]+)/i)?.[1]
    const title = cleanInline(explicitTitle || m[3] || `Escena ${m[1]}`)
    const timeRange = cleanInline(m[2] || `${i * 5}s-${(i + 1) * 5}s`)

    const visualMatch = chunk.match(
      /\*{0,2}(?:descripci[óo]n\s+visual(?:\s*\([^)]*\))?|visual|imagen|escena\s+visual)\*{0,2}\s*:\s*\*{0,2}([\s\S]*?)(?=\n\s*\*{0,2}(?:locuci[óo]n|narraci[óo]n|voz|audio|texto|subt[íi]tulo|$)|\n\s*$|$)/i,
    )?.[1]
    const audioMatch = chunk.match(
      /\*{0,2}(?:locuci[óo]n(?:\s*\([^)]*\))?|narraci[óo]n(?:\s*\([^)]*\))?|voz(?:\s+en\s+off)?|audio)\*{0,2}\s*:\s*\*{0,2}([\s\S]*?)(?=\n\s*\*{0,2}(?:descripci[óo]n|visual|t[íi]tulo|$)|\n\s*$|$)/i,
    )?.[1]

    const visual = cleanInline((visualMatch ?? '').replace(/\s+/g, ' '))
    const audioOrText = cleanInline((audioMatch ?? '').replace(/\s+/g, ' '))
    if (visual || audioOrText) {
      scenes.push({
        timeRange,
        title,
        visual: visual || title,
        ...(audioOrText ? { audioOrText } : {}),
      })
    }
  }

  if (scenes.length === 0) return null

  const objMatch = text.match(/\*{0,2}(?:objetivo|objective|tema)\*{0,2}\s*:\s*\*{0,2}([^\n]+)/i)?.[1]
  const fmtMatch = text.match(/\*{0,2}(?:formato|format)\*{0,2}\s*:\s*\*{0,2}([^\n]+)/i)?.[1]
  const durMatch = text.match(/\*{0,2}(?:duraci[óo]n(?:\s+estimada)?|duration)\*{0,2}\s*:\s*\*{0,2}([^\n]+)/i)?.[1]
  const hookMatch = text.match(/\*{0,2}(?:gancho(?:\s*\([^)]*\))?|hook)\*{0,2}\s*:\s*\*{0,2}([^\n]+)/i)?.[1]

  const checklistSection = text.split(/checklist[^\n]*\n/i)[1]
  const checklist = checklistSection
    ? checklistSection
        .split(/\r?\n/)
        .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ xX]?\])\s*/, '').replace(/\*\*/g, '').trim())
        .filter((l) => l.length > 4 && !/^#/.test(l))
        .slice(0, 8)
    : []

  return {
    objective: objMatch ? objMatch.replace(/\*\*/g, '').trim() : scenes[0].title,
    ...(fmtMatch ? { format: fmtMatch.replace(/\*\*/g, '').trim() } : {}),
    ...(durMatch ? { estimatedDuration: durMatch.replace(/\*\*/g, '').trim() } : {}),
    ...(hookMatch ? { hook: hookMatch.replace(/\*\*/g, '').trim() } : {}),
    scenes,
    ...(checklist.length > 0 ? { checklist } : {}),
  }
}

/**
 * Extracts a pre-video creation guide from JSON (English or Spanish keys) or Markdown scenes.
 */
export function extractAIVideoGuide(text: string): AIVideoGuide | null {
  for (const raw of collectJsonCandidates(text)) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const candidate = 'guide' in parsed ? (parsed as { guide?: unknown }).guide : parsed
        const normalized = normalizeGuideCandidate(candidate)
        if (normalized) return normalized
      }
    } catch {
      continue
    }
  }
  return extractMarkdownVideoGuide(text)
}

const DESTRUCTIVE_OP_TYPES: ReadonlySet<AIOperation['type']> = new Set([
  'delete_clip',
  'pack_clips',
  'set_sequence',
  'ripple_trim',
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
          case 'ripple_trim': {
            const track = currentStore.tracks.find((trk) => trk.clips.some((c) => c.id === op.clipId))
            const clip = track?.clips.find((c) => c.id === op.clipId)
            if (!track || !clip) {
              failed += 1
              break
            }
            const minDur = 0.1
            const oldEnd = clip.start + clip.duration
            let nextDuration = clip.duration
            let nextOffset = clip.offset ?? 0
            let shift = 0
            if (op.edge === 'end') {
              nextDuration = Math.max(minDur, clip.duration + op.delta)
              shift = nextDuration - clip.duration
            } else {
              const clampedDelta = Math.min(clip.duration - minDur, op.delta)
              nextDuration = Math.max(minDur, clip.duration - clampedDelta)
              nextOffset = Math.max(0, nextOffset + clampedDelta * (clip.speed ?? 1))
              shift = -clampedDelta
            }
            currentStore.updateClip(clip.id, { duration: nextDuration, offset: nextOffset })
            if (Math.abs(shift) > 0.0001) {
              const subsequent = track.clips
                .filter((c) => c.id !== clip.id && c.start >= oldEnd - 0.001)
                .sort((a, b) => (shift > 0 ? b.start - a.start : a.start - b.start))
              for (const other of subsequent) {
                currentStore.moveClip(other.id, Math.max(0, other.start + shift))
              }
            }
            applied += 1
            break
          }
          case 'set_clip_speed': {
            const clip = currentStore.tracks.flatMap((trk) => trk.clips).find((c) => c.id === op.clipId)
            if (clip) {
              const oldSpeed = clip.speed ?? 1
              const scaledDuration = Math.max(0.1, (clip.duration * oldSpeed) / op.speed)
              currentStore.updateClip(op.clipId, {
                speed: op.speed,
                duration: Math.round(scaledDuration * 100) / 100,
                ...(op.preservePitch !== undefined ? { preservePitch: op.preservePitch } : {}),
              })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'add_adjustment_layer': {
            const id = currentStore.addAdjustmentLayer(op.start, op.duration)
            if (id) applied += 1
            else failed += 1
            break
          }
          case 'set_clip_effect': {
            const clip = currentStore.tracks.flatMap((trk) => trk.clips).find((c) => c.id === op.clipId)
            if (clip) {
              const existing = clip.effects ?? []
              const idx = existing.findIndex((eff) => eff.effectId === op.effectId)
              const nextEffects = [...existing]
              if (idx >= 0) {
                nextEffects[idx] = {
                  ...nextEffects[idx],
                  enabled: op.enabled ?? nextEffects[idx].enabled,
                  intensity: op.intensity ?? op.params?.intensity ?? nextEffects[idx].intensity,
                  params: { ...nextEffects[idx].params, ...(op.params ?? {}) },
                }
              } else {
                nextEffects.push({
                  id: `eff-${crypto.randomUUID()}`,
                  effectId: op.effectId,
                  enabled: op.enabled ?? true,
                  intensity: op.intensity ?? op.params?.intensity ?? 100,
                  params: op.params ?? {},
                })
              }
              currentStore.updateClip(op.clipId, { effects: nextEffects })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'remove_clip_effect': {
            const clip = currentStore.tracks.flatMap((trk) => trk.clips).find((c) => c.id === op.clipId)
            if (clip && clip.effects?.some((eff) => eff.effectId === op.effectId)) {
              currentStore.updateClip(op.clipId, {
                effects: clip.effects.filter((eff) => eff.effectId !== op.effectId),
              })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'set_clip_crop': {
            const clip = currentStore.tracks.flatMap((trk) => trk.clips).find((c) => c.id === op.clipId)
            if (clip) {
              const curr = clip.crop ?? { l: 0, t: 0, r: 0, b: 0 }
              currentStore.updateClip(op.clipId, {
                crop: {
                  l: op.l ?? curr.l,
                  t: op.t ?? curr.t,
                  r: op.r ?? curr.r,
                  b: op.b ?? curr.b,
                },
              })
              applied += 1
            } else {
              failed += 1
            }
            break
          }
          case 'freeze_frame': {
            const id = currentStore.freezeFrame(op.clipId, op.time, op.duration)
            if (id) applied += 1
            else failed += 1
            break
          }
          case 'auto_balance_audio': {
            currentStore.autoAudioBalance()
            applied += 1
            break
          }
          case 'auto_scene_markers': {
            currentStore.autoSceneMarkers()
            applied += 1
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
    case 'ripple_trim': return `${t('Recorte ripple', 'Ripple trim')} [${op.clipId}] (${op.edge}, ${op.delta >= 0 ? '+' : ''}${op.delta}s)`
    case 'set_clip_speed': return `${t('Velocidad de clip', 'Clip speed')} [${op.clipId}] = ${op.speed}×`
    case 'add_adjustment_layer': return `${t('Añadir capa de ajuste', 'Add adjustment layer')}${op.start !== undefined ? ` (${op.start}s)` : ''}`
    case 'set_clip_effect': return `${t('Aplicar efecto', 'Apply effect')} "${op.effectId}" → [${op.clipId}]`
    case 'remove_clip_effect': return `${t('Quitar efecto', 'Remove effect')} "${op.effectId}" ← [${op.clipId}]`
    case 'set_clip_crop': return `${t('Recortar encuadre', 'Crop clip')} [${op.clipId}]`
    case 'freeze_frame': return `${t('Congelar fotograma', 'Freeze frame')} [${op.clipId}]${op.duration ? ` (${op.duration}s)` : ''}`
    case 'auto_balance_audio': return t('Balancear mezcla de audio automáticamente', 'Auto-balance audio mix')
    case 'auto_scene_markers': return t('Añadir marcadores automáticos de escena', 'Add automatic scene markers')
  }
}
