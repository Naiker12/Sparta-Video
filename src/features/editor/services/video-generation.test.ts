import { beforeEach, describe, expect, it } from 'vitest'
import { useEditorStore } from '../editor-store'
import { demoTracks } from '../editor-store.fixtures'
import {
  composeScenePrompt,
  insertGeneratedScenesIntoTimeline,
  parseGuideToVideoScenes,
  type VideoScenePlan,
} from './video-generation'

describe('AI multi-scene video generation pipeline', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Long Form AI Video',
      sequence: { width: 1080, height: 1920, frameRate: 30 },
      tracks: demoTracks.map((t) => ({ ...t, clips: [] })),
      assets: [],
      markers: [],
      playhead: 0,
      lockedTracks: [],
      mutedTracks: [],
    })
  })

  it('composes consistent prompts with camera motion, style, and continuity', () => {
    const prompt = composeScenePrompt({
      scenePrompt: 'Un creador entra a un estudio iluminado',
      cameraMotion: 'dolly-in',
      stylePreset: 'cinematic',
      continuityPrompt: 'chaqueta azul marino y luz cálida',
      sceneIndex: 0,
      totalScenes: 3,
    })
    expect(prompt).toContain('Un creador entra a un estudio iluminado')
    expect(prompt).toContain('dolly-in')
    expect(prompt).toContain('35mm')
    expect(prompt).toContain('chaqueta azul marino y luz cálida')
    expect(prompt).toContain('Scene 1 of 3')
  })

  it('converts a structured AIVideoGuide into ready-to-generate scenes', () => {
    const scenes = parseGuideToVideoScenes({
      objective: 'Reel de producto',
      scenes: [
        { timeRange: '0:00–0:04', title: 'Gancho', visual: 'Primer plano del producto girando', audioOrText: 'Mira esto' },
        { timeRange: '0:04–0:10', title: 'Demostración', visual: 'Uso real en escritorio', audioOrText: 'Así funciona' },
      ],
    })
    expect(scenes).toHaveLength(2)
    expect(scenes[0].durationSeconds).toBe(4)
    expect(scenes[1].durationSeconds).toBe(6)
    expect(scenes[0].prompt).toBe('Primer plano del producto girando')
  })

  it('stitches generated multi-scene video clips sequentially onto the timeline with markers', async () => {
    const mockBlob = new Blob([new Uint8Array([0, 1, 2, 3])], { type: 'video/mp4' })
    const scenes: VideoScenePlan[] = [
      { id: 's1', title: 'Escena 1', prompt: 'Intro', cameraMotion: 'dolly-in', durationSeconds: 5, status: 'done', blob: mockBlob, mimeType: 'video/mp4' },
      { id: 's2', title: 'Escena 2', prompt: 'Cuerpo', cameraMotion: 'tracking', durationSeconds: 6, status: 'done', blob: mockBlob, mimeType: 'video/mp4' },
    ]
    const result = await insertGeneratedScenesIntoTimeline(scenes, { startAt: 0, addMarkers: true })
    expect(result.inserted).toBe(2)
    expect(result.totalDuration).toBe(11)
    const state = useEditorStore.getState()
    expect(state.assets).toHaveLength(2)
    expect(state.markers.map((m) => m.label)).toEqual(['Escena 1', 'Escena 2'])
  })
})
