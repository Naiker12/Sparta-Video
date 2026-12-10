import { beforeEach, describe, expect, it } from 'vitest'
import {
  extractAIProposal,
  extractAIVideoGuide,
  applyAIOperations,
  formatOperationLabel,
  getDestructiveOperations,
  type AIProposal,
} from './ai-operations'
import { useEditorStore } from '../editor-store'
import { demoTracks, demoMedia } from '../editor-store.fixtures'

describe('AI operations and proposal parser', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Test Video',
      sequence: { width: 1920, height: 1080, frameRate: 24 },
      tracks: demoTracks,
      assets: demoMedia,
      markers: [],
      snapToFrames: true,
      mutedTracks: [],
      lockedTracks: [],
    })
  })

  it('extracts structured proposal from markdown json codeblock', () => {
    const raw = `Te sugiero esta estructura para mejorar el ritmo:
\`\`\`json
{
  "title": "Ajuste de ritmo y transiciones",
  "summary": "Corta la introducción y añade un marcador de clímax.",
  "operations": [
    { "type": "add_marker", "time": 10.5, "label": "Clímax" },
    { "type": "set_clip_volume", "clipId": "c2", "volume": 80 }
  ]
}
\`\`\`
¿Te parece bien?`

    const proposal = extractAIProposal(raw)
    expect(proposal).not.toBeNull()
    expect(proposal?.title).toBe('Ajuste de ritmo y transiciones')
    expect(proposal?.operations).toHaveLength(2)
    expect(proposal?.operations[0]).toEqual({ type: 'add_marker', time: 10.5, label: 'Clímax' })
  })

  it('applies operations safely to the editor store', () => {
    const proposal: AIProposal = {
      title: 'Mejoras automáticas',
      summary: 'Añadir marcador y ajustar volumen',
      operations: [
        { type: 'add_marker', time: 4.5, label: 'Punto de interés' },
        { type: 'set_clip_volume', clipId: 'c2', volume: 65 },
        { type: 'add_track', kind: 'audio' },
      ],
    }

    const result = applyAIOperations(proposal.operations)
    expect(result.applied).toBe(3)
    expect(result.failed).toBe(0)

    const state = useEditorStore.getState()
    expect(state.markers.some((m) => m.label === 'Punto de interés')).toBe(true)
    const clip2 = state.tracks.flatMap((t) => t.clips).find((c) => c.id === 'c2')
    expect(clip2?.volume).toBe(65)
  })

  it('formats human readable labels for each operation type', () => {
    expect(formatOperationLabel({ type: 'add_marker', time: 3, label: 'Test' })).toContain('Test')
    expect(formatOperationLabel({ type: 'delete_clip', clipId: 'c1' })).toContain('c1')
    expect(formatOperationLabel({ type: 'set_clip_volume', clipId: 'c2', volume: 50 })).toContain('50%')
    expect(formatOperationLabel({ type: 'set_clip_fades', clipId: 'c1', fadeIn: 0.5, fadeOut: 0.5 })).toContain('c1')
    expect(formatOperationLabel({ type: 'set_sequence', width: 1080, height: 1920, frameRate: 30 })).toContain('1080×1920')
  })

  it('applies extended AI studio operations (fades, transform, sequence, pack_clips)', () => {
    const result = applyAIOperations([
      { type: 'set_clip_fades', clipId: 'c1', fadeIn: 0.6, fadeOut: 0.8 },
      { type: 'set_clip_transform', clipId: 'c1', scaleX: 115, scaleY: 115 },
      { type: 'set_clip_blend', clipId: 'c1', blendMode: 'screen' },
      { type: 'duplicate_clip', clipId: 'c1' },
      { type: 'pack_clips', trackId: 'v1' },
      { type: 'set_sequence', width: 1080, height: 1920, frameRate: 30 },
    ])
    expect(result.applied).toBe(6)
    expect(result.failed).toBe(0)
    const state = useEditorStore.getState()
    const c1 = state.tracks[0].clips.find((c) => c.id === 'c1')
    expect(c1?.fadeIn).toBe(0.6)
    expect(c1?.fadeOut).toBe(0.8)
    expect(c1?.transform?.scaleX).toBe(115)
    expect(c1?.blendMode).toBe('screen')
    expect(state.sequence).toEqual({ width: 1080, height: 1920, frameRate: 30 })
  })

  it('applies add_text_clip and generate_subtitles AI operations onto the timeline', () => {
    const result = applyAIOperations([
      {
        type: 'add_text_clip',
        text: 'GANCHO INICIAL PRO',
        start: 0,
        duration: 2.5,
        presetId: 'editorial-hook',
      },
      {
        type: 'generate_subtitles',
        presetId: 'hormozi-karaoke',
        entries: [
          { text: 'Uno dos tres probando', start: 3, duration: 2 },
          { text: 'Subtítulos con karaoke activo', start: 5.2, duration: 2.4 },
        ],
      },
    ])
    expect(result.applied).toBe(2)
    expect(result.failed).toBe(0)
    const allClips = useEditorStore.getState().tracks.flatMap((t) => t.clips)
    expect(allClips.some((c) => c.text === 'GANCHO INICIAL PRO')).toBe(true)
    expect(allClips.some((c) => c.text === 'Subtítulos con karaoke activo')).toBe(true)
    expect(formatOperationLabel({ type: 'add_text_clip', text: 'HOLA', start: 1 })).toContain('HOLA')
  })

  it('extracts structured pre-video creation guide from proposal or standalone json', () => {
    const withGuide = `Aquí tienes la guía previa para tu reel:
\`\`\`json
{
  "title": "Montaje inicial Reel 9:16",
  "summary": "Configura vertical y añade gancho inicial.",
  "guide": {
    "objective": "Presentación rápida para Reels",
    "format": "9:16 Vertical · 1080×1920 · 30 fps",
    "estimatedDuration": "15 s",
    "hook": "Arranca con pregunta directa en 2 segundos",
    "scenes": [
      { "timeRange": "0:00–0:03", "title": "Gancho", "visual": "Plano medio + titular", "audioOrText": "¿Sabías esto?" }
    ],
    "checklist": ["Ajustar secuencia a 9:16", "Importar clip principal", "Revisar subtítulos"]
  },
  "operations": [
    { "type": "set_sequence", "width": 1080, "height": 1920, "frameRate": 30 },
    { "type": "add_marker", "time": 0, "label": "Gancho" }
  ]
}
\`\`\``

    const proposal = extractAIProposal(withGuide)
    expect(proposal?.guide?.objective).toBe('Presentación rápida para Reels')
    expect(proposal?.guide?.scenes).toHaveLength(1)
    expect(proposal?.guide?.checklist).toHaveLength(3)

    const guideOnly = `\`\`\`json
{
  "objective": "Guía previa sin operaciones",
  "checklist": ["Definir guion", "Elegir música en Audio"]
}
\`\`\``
    const extractedGuide = extractAIVideoGuide(guideOnly)
    expect(extractedGuide?.objective).toBe('Guía previa sin operaciones')
    expect(extractedGuide?.checklist).toHaveLength(2)
  })

  it('commits all AI operations as a single atomic undoable transaction', () => {
    useEditorStore.setState({ past: [], future: [] })
    const initialMarkers = useEditorStore.getState().markers.length
    const initialSequence = useEditorStore.getState().sequence

    const result = applyAIOperations([
      { type: 'add_marker', time: 1, label: 'M1' },
      { type: 'add_marker', time: 2, label: 'M2' },
      { type: 'set_clip_volume', clipId: 'c2', volume: 40 },
      { type: 'set_sequence', width: 1080, height: 1920, frameRate: 30 },
    ])

    expect(result.applied).toBe(4)
    expect(useEditorStore.getState().past).toHaveLength(1)

    useEditorStore.getState().undo()
    const reverted = useEditorStore.getState()
    expect(reverted.markers).toHaveLength(initialMarkers)
    expect(reverted.sequence).toEqual(initialSequence)
    expect(reverted.past).toHaveLength(0)
  })

  it('flags destructive or structural operations for confirmation', () => {
    const destructive = getDestructiveOperations([
      { type: 'add_marker', time: 1, label: 'Intro' },
      { type: 'delete_clip', clipId: 'c1' },
      { type: 'set_sequence', width: 1080, height: 1920, frameRate: 30 },
      { type: 'ripple_trim', clipId: 'c1', edge: 'end', delta: -1 },
      { type: 'set_clip_volume', clipId: 'c2', volume: 80 },
    ])
    expect(destructive).toHaveLength(3)
    expect(destructive.map((op) => op.type)).toEqual(['delete_clip', 'set_sequence', 'ripple_trim'])
  })

  it('applies Phase K operations (speed, crop, effects, adjustment layer, freeze frame, ripple trim, auto audio/markers)', () => {
    const firstClip = useEditorStore.getState().tracks[0]?.clips[0]
    expect(firstClip).toBeDefined()
    const clipId = firstClip!.id

    const result = applyAIOperations([
      { type: 'set_clip_speed', clipId, speed: 2, preservePitch: true },
      { type: 'set_clip_crop', clipId, l: 10, r: 10 },
      { type: 'set_clip_effect', clipId, effectId: 'cine-teal-orange', params: { intensity: 75 } },
      { type: 'add_adjustment_layer', start: 0, duration: 5 },
      { type: 'freeze_frame', clipId, time: firstClip!.start + 0.5, duration: 2 },
      { type: 'auto_balance_audio' },
      { type: 'auto_scene_markers' },
    ])

    expect(result.failed).toBe(0)
    expect(result.applied).toBe(7)

    const updated = useEditorStore.getState().tracks.flatMap((t) => t.clips).find((c) => c.id === clipId)
    expect(updated?.speed).toBe(2)
    expect(updated?.preservePitch).toBe(true)
    expect(updated?.crop).toEqual({ l: 10, t: 0, r: 10, b: 0 })
    expect(updated?.effects?.some((e) => e.effectId === 'cine-teal-orange')).toBe(true)

    const allClips = useEditorStore.getState().tracks.flatMap((t) => t.clips)
    expect(allClips.some((c) => c.kind === 'adjustment')).toBe(true)

    // Remove the effect
    const removeRes = applyAIOperations([{ type: 'remove_clip_effect', clipId, effectId: 'cine-teal-orange' }])
    expect(removeRes.applied).toBe(1)
    const afterRemove = useEditorStore.getState().tracks.flatMap((t) => t.clips).find((c) => c.id === clipId)
    expect(afterRemove?.effects?.some((e) => e.effectId === 'cine-teal-orange')).toBe(false)

    // Ripple trim end
    const beforeDur = afterRemove!.duration
    const trimRes = applyAIOperations([{ type: 'ripple_trim', clipId, edge: 'end', delta: -0.5 }])
    expect(trimRes.applied).toBe(1)
    const afterTrim = useEditorStore.getState().tracks.flatMap((t) => t.clips).find((c) => c.id === clipId)
    expect(afterTrim!.duration).toBeCloseTo(Math.max(0.1, beforeDur - 0.5), 2)
  })

  it('extracts AIVideoGuide from Markdown H4 Spanish scenes and Spanish JSON keys', () => {
    const markdownReply = `
#### Escena 3 (0:10 - 0:15) | El Obstáculo Real
**Título:** El peso invisible
**Descripción Visual (Stickman):** Aparecen múltiples bloques negros flotantes sobre el Stickman.
**Locución (Narración):** "El 90% confía solo en las ganas y olvida construir sistemas diarios."

#### Escena 4 (0:15 - 0:20) | El Cierre
**Título:** El nuevo enfoque
**Descripción Visual (Stickman):** El Stickman dibuja una pequeña escalera paso a paso.
**Locución (Narración):** "No necesitas más motivación, necesitas pequeños hábitos."

Checklist de Montaje en Sparta Video
- Configuración de Secuencia: 1080x1920 a 24 fps
- Subtítulos y Textos Dinámicos: aplicar hormozi-karaoke
`
    const parsedMd = extractAIVideoGuide(markdownReply)
    expect(parsedMd?.scenes).toHaveLength(2)
    expect(parsedMd?.scenes?.[0].title).toBe('El peso invisible')
    expect(parsedMd?.scenes?.[0].timeRange).toBe('0:10 - 0:15')
    expect(parsedMd?.scenes?.[0].audioOrText).toContain('sistemas diarios')
    expect(parsedMd?.checklist).toHaveLength(2)

    const spanishJson = '```json\n{"objetivo":"Video Stickman","escenas":[{"tiempo":"0-5s","titulo":"Gancho","descripcionVisual":"Stickman corriendo","narracion":"Hola"}]}\n```'
    const parsedEs = extractAIVideoGuide(spanishJson)
    expect(parsedEs?.objective).toBe('Video Stickman')
    expect(parsedEs?.scenes?.[0].title).toBe('Gancho')
    expect(parsedEs?.scenes?.[0].visual).toBe('Stickman corriendo')
  })
})
