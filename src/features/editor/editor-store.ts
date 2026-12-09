import { create } from 'zustand'
import { usePlayheadStore } from './playback/playhead-store'
import type { Clip, MediaItem, SequenceSettings, SilenceSuggestion, TimelineMarker, Track, TranscriptCue } from './model'
import { parseDurationFromDetail } from './services/media-storage'
import { getDefaultTextAnimation, getDefaultTextStyle, getTextPreset, TEXT_STYLE_PRESETS } from './services/text-presets'

export type AddTextClipOptions = {
  text?: string
  presetId?: string
  at?: number
  duration?: number
  trackId?: string
}

export type SubtitleEntryInput = {
  text: string
  start: number
  duration: number
  presetId?: string
}

export type ProjectSnapshot = Pick<EditorState, 'projectName' | 'sequence' | 'tracks' | 'assets' | 'markers' | 'transcript' | 'silenceSuggestions' | 'snapToFrames' | 'mutedTracks' | 'lockedTracks' | 'selectedClipId' | 'selectedClipIds' | 'selectedMediaId'>
export type EditorState = {
  projectName: string; sequence: SequenceSettings; tracks: Track[]; assets: MediaItem[]; markers: TimelineMarker[]; transcript: TranscriptCue[]; silenceSuggestions: SilenceSuggestion[]
  selectedClipId: string; selectedClipIds: string[]; selectedMediaId: string | null; playhead: number; zoom: number; playing: boolean; snapToFrames: boolean
  activeTool: 'select' | 'razor'
  mutedTracks: string[]; lockedTracks: string[]; past: ProjectSnapshot[]; future: ProjectSnapshot[]
  setProjectName: (name: string) => void; setSequence: (sequence: SequenceSettings) => void
  setActiveTool: (tool: 'select' | 'razor') => void
  selectClip: (id: string, options?: { toggle?: boolean; append?: boolean }) => void
  selectMultipleClips: (ids: string[], options?: { toggle?: boolean; append?: boolean }) => void
  selectAllClips: () => void
  clearClipSelection: () => void
  deleteSelectedClips: () => void
  moveSelectedClips: (deltaTime: number) => void
  selectMedia: (id: string) => void; setPlayhead: (time: number) => void
  setZoom: (zoom: number) => void; setPlaying: (playing: boolean) => void; addAssets: (assets: MediaItem[]) => void
  updateAsset: (assetId: string, changes: Partial<Pick<MediaItem, 'title' | 'type' | 'detail' | 'thumb' | 'status' | 'durationSeconds' | 'width' | 'height' | 'sourcePath' | 'proxyPath'>>) => void; removeAsset: (assetId: string) => void
  addMedia: (asset: MediaItem, at?: number, trackId?: string) => string
  addTextClip: (options?: AddTextClipOptions) => string
  addSubtitleSequence: (entries: SubtitleEntryInput[], options?: { replaceExisting?: boolean }) => number
  setTranscript: (entries: TranscriptCue[]) => void
  setSilenceSuggestions: (entries: SilenceSuggestion[]) => void
  splitClipRange: (clipId: string, start: number, end: number) => number
  clearAllSubtitles: () => number
  applyPresetToAllSubtitles: (presetId: string) => number
  calibrateAllSubtitles: (sourceClipId: string) => number
  nudgeAllSubtitlesTime: (deltaSeconds: number) => number
  autoGenerateSubtitles: (presetId?: string, customScript?: string) => number
  updateClip: (clipId: string, changes: Partial<Clip>) => void
  addAdjustmentLayer: (start?: number, duration?: number) => string
  freezeFrame: (clipId: string, atTime?: number, duration?: number) => string | null
  moveClip: (clipId: string, start: number, duration?: number) => void; moveClipToNewTrack: (clipId: string) => void; splitClip: (clipId: string, time: number) => void
  deleteClip: (clipId: string) => void; duplicateClip: (clipId: string) => string; ripplePackTrack: (trackId?: string) => number; autoAudioBalance: () => number; autoSceneMarkers: () => number
  addMarker: (time: number, label?: string) => void; removeMarker: (markerId: string) => void; toggleSnap: () => void; addTrack: (kind: 'video' | 'audio') => void
  toggleMute: (id: string) => void; toggleLock: (id: string) => void; undo: () => void; redo: () => void
  runTransaction: <T>(fn: () => T) => T
  loadProject: (project: PersistedProjectState) => void; resetProject: () => void
}
export type PersistedProjectState = Pick<EditorState, 'projectName' | 'sequence' | 'tracks' | 'assets' | 'markers' | 'snapToFrames' | 'mutedTracks' | 'lockedTracks'> & { transcript?: TranscriptCue[]; silenceSuggestions?: SilenceSuggestion[] }

let nextClip = 10
let nextMarker = 1
let lastHistoryGroup: string | null = null
let lastHistoryGroupAt = 0
let transactionDepth = 0
let transactionBaseSnapshot: ProjectSnapshot | null = null
const copyTracks = (tracks: Track[]): Track[] => tracks.map((track) => ({
  ...track,
  clips: track.clips.map((clip) => ({
    ...clip,
    transform: clip.transform ? { ...clip.transform } : undefined,
    keyframes: clip.keyframes?.map((keyframe) => ({ ...keyframe })),
    textStyle: clip.textStyle ? { ...clip.textStyle } : undefined,
    textAnimation: clip.textAnimation ? { ...clip.textAnimation } : undefined,
    clipAnimation: clip.clipAnimation ? { ...clip.clipAnimation } : undefined,
    crop: clip.crop ? { ...clip.crop } : undefined,
    effects: clip.effects?.map((eff) => ({ ...eff, params: { ...eff.params } })),
    transitionIn: clip.transitionIn ? { ...clip.transitionIn, params: clip.transitionIn.params ? { ...clip.transitionIn.params } : undefined } : undefined,
    transitionOut: clip.transitionOut ? { ...clip.transitionOut, params: clip.transitionOut.params ? { ...clip.transitionOut.params } : undefined } : undefined,
  })),
}))
const copyMarkers = (markers: TimelineMarker[]) => markers.map((marker) => ({ ...marker }))
const snapshot = (state: EditorState): ProjectSnapshot => ({
  projectName: state.projectName,
  sequence: state.sequence,
  tracks: state.tracks,
  assets: state.assets,
  markers: state.markers,
  transcript: state.transcript,
  silenceSuggestions: state.silenceSuggestions,
  snapToFrames: state.snapToFrames,
  mutedTracks: state.mutedTracks,
  lockedTracks: state.lockedTracks,
  selectedClipId: state.selectedClipId,
  selectedClipIds: state.selectedClipIds,
  selectedMediaId: state.selectedMediaId,
})
const applySnapshot = (state: ProjectSnapshot): ProjectSnapshot => state
const commit = (state: EditorState, updates: Partial<EditorState>, groupKey?: string): Partial<EditorState> => {
  if (transactionDepth > 0) {
    return { ...updates }
  }
  const now = Date.now()
  const coalesce = !!groupKey && groupKey === lastHistoryGroup && now - lastHistoryGroupAt < 500
  lastHistoryGroup = groupKey ?? null
  lastHistoryGroupAt = now
  return { ...updates, past: coalesce ? state.past : [...state.past.slice(-49), snapshot(state)], future: [] }
}
export type ProjectSaveStatus = 'saving' | 'saved' | 'unsaved' | 'error'
let projectSaveStatus: ProjectSaveStatus = 'saved'
const PROJECT_SAVE_EVENT = 'sparta-project-save-status'
const publishSaveStatus = (status: ProjectSaveStatus) => {
  projectSaveStatus = status
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<ProjectSaveStatus>(PROJECT_SAVE_EVENT, { detail: status }))
}
export const getProjectSaveStatus = () => projectSaveStatus

const emptyTracks = (): Track[] => [
  { id: 'v1', name: 'Video 01', kind: 'video', clips: [] },
  { id: 'a1', name: 'Audio 01', kind: 'audio', clips: [] },
]

export const retryProjectSave = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sparta-project-save-retry'))
  }
}

export const setProjectSaveStatus = (status: ProjectSaveStatus) => {
  publishSaveStatus(status)
}

export const subscribeProjectSaveStatus = (listener: (status: ProjectSaveStatus) => void) => {
  const handle = (event: Event) => listener((event as CustomEvent<ProjectSaveStatus>).detail)
  window.addEventListener(PROJECT_SAVE_EVENT, handle)
  return () => window.removeEventListener(PROJECT_SAVE_EVENT, handle)
}

const valuesEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i += 1) {
      if (!valuesEqual(a[i], b[i])) return false
    }
    return true
  }
  const recA = a as Record<string, unknown>
  const recB = b as Record<string, unknown>
  const keysA = Object.keys(recA)
  const keysB = Object.keys(recB)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(recB, key) || !valuesEqual(recA[key], recB[key])) return false
  }
  return true
}

export const getPersistable = (state: EditorState = useEditorStore.getState()): PersistedProjectState => ({
  projectName: state.projectName,
  sequence: { ...state.sequence },
  tracks: copyTracks(state.tracks),
  assets: state.assets.map((asset) => ({ ...asset })),
  markers: copyMarkers(state.markers),
  snapToFrames: state.snapToFrames,
  mutedTracks: [...state.mutedTracks],
  lockedTracks: [...state.lockedTracks],
  transcript: state.transcript.map((cue) => ({ ...cue })),
  silenceSuggestions: state.silenceSuggestions.map((suggestion) => ({ ...suggestion })),
})

export const useEditorStore = create<EditorState>()((set, get) => ({
  projectName: 'Sin título', sequence: { width: 1920, height: 1080, frameRate: 24 },
  tracks: emptyTracks(), assets: [], markers: [], transcript: [], silenceSuggestions: [], selectedClipId: '', selectedClipIds: [], selectedMediaId: null,
  playhead: 0, zoom: 1, playing: false, snapToFrames: true, activeTool: 'select', mutedTracks: [], lockedTracks: [], past: [], future: [],
  setProjectName: (name) => set((state) => { const projectName = name.trim() || 'Sin título'; return projectName === state.projectName ? state : commit(state, { projectName }) }),
  setSequence: (sequence) => set((state) => {
    if (valuesEqual(sequence, state.sequence)) return state
    const prev = state.sequence
    const next = { ...sequence }
    const rx = prev.width > 0 ? next.width / prev.width : 1
    const ry = prev.height > 0 ? next.height / prev.height : 1

    if (rx === 1 && ry === 1) {
      return commit(state, { sequence: next })
    }

    const tracks = state.tracks.map((track) => {
      let trackChanged = false
      const clips = track.clips.map((clip) => {
        const hasTransform = Boolean(clip.transform)
        const hasPosKeyframes = Boolean(clip.keyframes?.some((kf) => kf.property === 'position'))
        if (!hasTransform && !hasPosKeyframes) return clip
        trackChanged = true
        const updated: Clip = { ...clip }
        if (updated.transform) {
          updated.transform = {
            ...updated.transform,
            x: Math.round(updated.transform.x * rx * 10) / 10,
            y: Math.round(updated.transform.y * ry * 10) / 10,
          }
        }
        if (hasPosKeyframes && updated.keyframes) {
          updated.keyframes = updated.keyframes.map((kf) => {
            if (kf.property === 'position') {
              return {
                ...kf,
                valueX: kf.valueX !== undefined ? Math.round(kf.valueX * rx * 10) / 10 : undefined,
                valueY: kf.valueY !== undefined ? Math.round(kf.valueY * ry * 10) / 10 : undefined,
              }
            }
            return kf
          })
        }
        return updated
      })
      return trackChanged ? { ...track, clips } : track
    })

    return commit(state, { sequence: next, tracks })
  }),
  setActiveTool: (activeTool) => set({ activeTool }),
  selectClip: (id, options) => set((state) => {
    if (!id) return { selectedClipId: '', selectedClipIds: [], selectedMediaId: null }
    if (options?.toggle) {
      const nextIds = state.selectedClipIds.includes(id)
        ? state.selectedClipIds.filter((item) => item !== id)
        : [...state.selectedClipIds, id]
      return {
        selectedClipIds: nextIds,
        selectedClipId: nextIds[nextIds.length - 1] ?? '',
        selectedMediaId: null,
      }
    }
    if (options?.append) {
      const nextIds = state.selectedClipIds.includes(id) ? state.selectedClipIds : [...state.selectedClipIds, id]
      return {
        selectedClipIds: nextIds,
        selectedClipId: id,
        selectedMediaId: null,
      }
    }
    return {
      selectedClipId: id,
      selectedClipIds: [id],
      selectedMediaId: null,
    }
  }),
  selectMultipleClips: (ids, options) => set((state) => {
    if (!ids || ids.length === 0) return { selectedClipId: '', selectedClipIds: [], selectedMediaId: null }
    if (options?.append) {
      const merged = Array.from(new Set([...state.selectedClipIds, ...ids]))
      return {
        selectedClipIds: merged,
        selectedClipId: merged[merged.length - 1] ?? '',
        selectedMediaId: null,
      }
    }
    return {
      selectedClipIds: ids,
      selectedClipId: ids[0] ?? '',
      selectedMediaId: null,
    }
  }),
  selectAllClips: () => set((state) => {
    const allIds = state.tracks
      .filter((t) => !state.lockedTracks.includes(t.id))
      .flatMap((t) => t.clips.map((c) => c.id))
    return {
      selectedClipIds: allIds,
      selectedClipId: allIds[0] ?? '',
      selectedMediaId: null,
    }
  }),
  clearClipSelection: () => set({ selectedClipId: '', selectedClipIds: [] }),
  deleteSelectedClips: () => set((state) => {
    const idsToDelete = new Set(
      state.selectedClipIds.length > 0 ? state.selectedClipIds : state.selectedClipId ? [state.selectedClipId] : [],
    )
    if (idsToDelete.size === 0) return state
    const tracks = state.tracks.map((track) => {
      if (state.lockedTracks.includes(track.id)) return track
      const remaining = track.clips.filter((c) => !idsToDelete.has(c.id))
      return remaining.length === track.clips.length ? track : { ...track, clips: remaining }
    })
    return {
      ...commit(state, { tracks }),
      selectedClipId: '',
      selectedClipIds: [],
    }
  }),
  moveSelectedClips: (deltaTime) => set((state) => {
    const ids = new Set(
      state.selectedClipIds.length > 0 ? state.selectedClipIds : state.selectedClipId ? [state.selectedClipId] : [],
    )
    if (ids.size === 0 || Math.abs(deltaTime) < 0.001) return state
    const fps = state.sequence.frameRate
    const tracks = state.tracks.map((track) => {
      if (state.lockedTracks.includes(track.id)) return track
      let changed = false
      const clips = track.clips.map((c) => {
        if (!ids.has(c.id)) return c
        const rawStart = Math.max(0, c.start + deltaTime)
        const nextStart = state.snapToFrames ? Math.round(rawStart * fps) / fps : rawStart
        if (nextStart === c.start) return c
        changed = true
        return { ...c, start: nextStart }
      })
      return changed ? { ...track, clips } : track
    })
    return commit(state, { tracks })
  }),
  selectMedia: (id) => set({ selectedMediaId: id, selectedClipId: '', selectedClipIds: [] }),
  setPlayhead: (time) => {
    const next = Math.max(0, time)
    usePlayheadStore.getState().seek(next)
    set({ playhead: next })
  },
  setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(2.4, zoom)) }),
  setPlaying: (playing) => set({ playing }),
  addAssets: (assets) => set((state) => {
    const known = new Set(state.assets.map((asset) => asset.id))
    const added = assets.filter((asset) => !known.has(asset.id)).map((asset) => ({ ...asset, status: asset.status ?? 'catalog-only' }))
    return added.length ? commit(state, { assets: [...state.assets, ...added] }) : state
  }),
  updateAsset: (assetId, changes) => set((state) => {
    const current = state.assets.find((asset) => asset.id === assetId)
    if (!current || Object.entries(changes).every(([key, value]) => current[key as keyof MediaItem] === value)) return state
    const assets = state.assets.map((asset) => asset.id === assetId ? { ...asset, ...changes } : asset)
    const fps = state.sequence.frameRate
    const nextDuration =
      changes.durationSeconds && changes.durationSeconds > 0
        ? (state.snapToFrames ? Math.round(changes.durationSeconds * fps) / fps : changes.durationSeconds)
        : null
    const shouldUpdateTracks = Boolean(changes.title || nextDuration)
    const tracks = shouldUpdateTracks ? state.tracks.map((track) => {
      if (!track.clips.some((clip) => clip.sourceAssetId === assetId)) return track
      return {
        ...track,
        clips: track.clips.map((clip) => {
          if (clip.sourceAssetId !== assetId) return clip
          const updatedClip: Clip = { ...clip }
          if (changes.title) updatedClip.title = changes.title
          if (
            nextDuration &&
            nextDuration > 0 &&
            (Math.abs(clip.duration - 6) < 0.08 || Math.abs(clip.duration - 12) < 0.08)
          ) {
            updatedClip.duration = nextDuration
            if (clip.start > 0 && clip.start <= 0.16 && track.clips.length === 1) {
              updatedClip.start = 0
            }
          }
          return updatedClip
        }),
      }
    }) : state.tracks
    return commit(state, { assets, tracks })
  }),
  removeAsset: (assetId) => set((state) => {
    if (!state.assets.some((asset) => asset.id === assetId)) return state
    const removedClipIds = new Set(state.tracks.flatMap((track) => track.clips.filter((clip) => clip.sourceAssetId === assetId).map((clip) => clip.id)))
    const tracks = state.tracks.map((track) => {
      const remaining = track.clips.filter((clip) => clip.sourceAssetId !== assetId)
      return remaining.length === track.clips.length ? track : { ...track, clips: remaining }
    })
    return {
      ...commit(state, { assets: state.assets.filter((asset) => asset.id !== assetId), tracks }),
      selectedMediaId: state.selectedMediaId === assetId ? null : state.selectedMediaId,
      selectedClipId: removedClipIds.has(state.selectedClipId) ? '' : state.selectedClipId,
    }
  }),
  addMedia: (asset, at, trackId) => {
    const kind = asset.type === 'audio' ? 'audio' : 'video'
    let clipId = ''
    set((state) => {
      const requested = trackId ? state.tracks.find((track) => track.id === trackId) : undefined
      let target = requested?.kind === kind && !state.lockedTracks.includes(requested.id) ? requested : undefined
      if (!target) {
        target = state.tracks.find((track) => track.kind === kind && !state.lockedTracks.includes(track.id))
      }
      let tracks = state.tracks
      if (!target) {
        let num = tracks.filter((t) => t.kind === kind).length + 1
        const prefix = kind === 'video' ? 'v' : 'a'
        while (tracks.some((t) => t.id === `${prefix}${num}`)) num += 1
        target = {
          id: `${prefix}${num}`,
          name: kind === 'video' ? `Vídeo ${String(num).padStart(2, '0')}` : `Audio ${String(num).padStart(2, '0')}`,
          kind,
          clips: [],
        }
        tracks = [...tracks, target]
      }
      const latestAsset = state.assets.find((item) => item.id === asset.id) ?? asset
      const resolvedDuration =
        latestAsset.durationSeconds ??
        parseDurationFromDetail(latestAsset.detail) ??
        (kind === 'audio' ? 12 : 6)
      const fps = state.sequence.frameRate
      const duration = Math.max(
        1 / fps,
        state.snapToFrames ? Math.round(resolvedDuration * fps) / fps : resolvedDuration,
      )

      // Auto-adapt sequence format if timeline has no video clips yet and incoming video format is known
      let nextSequence = state.sequence
      const hasExistingVideoClips = state.tracks.some((t) => t.kind === 'video' && t.clips.length > 0)
      if (!hasExistingVideoClips && kind === 'video' && latestAsset.width && latestAsset.height) {
        if (latestAsset.height > latestAsset.width && state.sequence.width > state.sequence.height) {
          nextSequence = { ...state.sequence, width: 1080, height: 1920 }
        } else if (latestAsset.width > latestAsset.height && state.sequence.height > state.sequence.width) {
          nextSequence = { ...state.sequence, width: 1920, height: 1080 }
        }
      }

      clipId = `c${nextClip++}`
      while (tracks.some((track) => track.clips.some((item) => item.id === clipId))) clipId = `c${nextClip++}`
      const clip: Clip = {
        id: clipId,
        title: latestAsset.title,
        sourceAssetId: latestAsset.id,
        start: 0,
        duration,
        color: latestAsset.thumb === 'cliff' ? 'olive' : latestAsset.thumb === 'harbor' ? 'blue' : 'sand',
        thumbnail: latestAsset.thumb,
        kind,
        transform: { x: nextSequence.width / 2, y: nextSequence.height / 2, scaleX: 100, scaleY: 100, rotation: 0 },
        uniformScale: true,
        opacity: 100,
        blendMode: 'normal',
        volume: 100,
        fadeIn: 0,
        fadeOut: 0,
        keyframes: [],
      }
      const rawStart = at ?? (target.clips.length === 0 ? 0 : target.clips.reduce((end, item) => Math.max(end, item.start + item.duration), 0))
      const start = state.snapToFrames ? Math.round(rawStart * fps) / fps : rawStart
      tracks = tracks.map((track) => track.id === target!.id ? { ...track, clips: [...track.clips, { ...clip, start }] } : track)
      return { ...commit(state, { tracks, sequence: nextSequence }), selectedClipId: clip.id, selectedMediaId: null }
    })
    return clipId
  },
  addTextClip: (options) => {
    let clipId = ''
    set((state) => {
      const preset = getTextPreset(options?.presetId)
      const text = (options?.text ?? preset.sampleText).trim() || preset.sampleText
      const duration = Math.max(0.5, options?.duration ?? preset.defaultDuration)
      const fps = state.sequence.frameRate
      const rawStart = options?.at ?? state.playhead ?? 0
      const start = state.snapToFrames ? Math.round(Math.max(0, rawStart) * fps) / fps : Math.max(0, rawStart)

      let tracks = state.tracks
      let target: Track | undefined
      if (options?.trackId) {
        const req = tracks.find((t) => t.id === options.trackId)
        if (req && req.kind === 'video' && !state.lockedTracks.includes(req.id)) target = req
      }
      if (!target) {
        // Prefer an existing unlocked video track that doesn't overlap at [start, start+duration], or a dedicated text track
        target = tracks.find(
          (t) =>
            t.kind === 'video' &&
            !state.lockedTracks.includes(t.id) &&
            !t.clips.some((c) => start < c.start + c.duration && start + duration > c.start),
        )
      }
      if (!target) {
        // Create a dedicated overlay video track for titles/captions
        let num = tracks.filter((t) => t.kind === 'video').length + 1
        while (tracks.some((t) => t.id === `v${num}`)) num += 1
        const newTrack: Track = { id: `v${num}`, name: `Texto ${String(num).padStart(2, '0')}`, kind: 'video', clips: [] }
        tracks = [...tracks, newTrack]
        target = newTrack
      }

      clipId = `c${nextClip++}`
      while (tracks.some((track) => track.clips.some((item) => item.id === clipId))) clipId = `c${nextClip++}`

      const shortTitle = text.length > 26 ? `${text.slice(0, 26)}…` : text
      const clip: Clip = {
        id: clipId,
        title: shortTitle,
        text,
        textStyle: getDefaultTextStyle(preset.id),
        textAnimation: getDefaultTextAnimation(preset.id),
        start,
        duration,
        color: 'violet',
        thumbnail: 'text-overlay',
        kind: 'video',
        transform: { x: state.sequence.width / 2, y: state.sequence.height / 2, scaleX: 100, scaleY: 100, rotation: 0 },
        uniformScale: true,
        opacity: 100,
        blendMode: 'normal',
        volume: 100,
        fadeIn: 0,
        fadeOut: 0,
        keyframes: [],
      }

      tracks = tracks.map((track) => (track.id === target!.id ? { ...track, clips: [...track.clips, clip] } : track))
      return { ...commit(state, { tracks }), selectedClipId: clip.id, selectedMediaId: null }
    })
    return clipId
  },
  addSubtitleSequence: (entries, options) => {
    let added = 0
    if (!entries.length) return 0
    set((state) => {
      const fps = state.sequence.frameRate
      let tracks = state.tracks
      // Find or create a dedicated Subtitles track (like CapCut Pro's Captions lane)
      let subTrack = tracks.find(
        (t) =>
          t.kind === 'video' &&
          !state.lockedTracks.includes(t.id) &&
          t.name.toLowerCase().includes('sub'),
      )
      if (!subTrack) {
        let num = tracks.filter((t) => t.kind === 'video').length + 1
        while (tracks.some((t) => t.id === `v${num}`)) num += 1
        subTrack = { id: `v${num}`, name: 'Subtítulos IA', kind: 'video', clips: [] }
        tracks = [...tracks, subTrack]
      }

      const newClips: Clip[] = []
      let lastId = ''
      for (const entry of entries) {
        const cleanText = entry.text.trim()
        if (!cleanText) continue
        const preset = getTextPreset(entry.presetId ?? 'hormozi-karaoke')
        const start = state.snapToFrames ? Math.round(Math.max(0, entry.start) * fps) / fps : Math.max(0, entry.start)
        const duration = Math.max(0.4, state.snapToFrames ? Math.round(entry.duration * fps) / fps : entry.duration)
        let id = `c${nextClip++}`
        while (tracks.some((t) => t.clips.some((c) => c.id === id)) || newClips.some((c) => c.id === id)) id = `c${nextClip++}`
        lastId = id
        added += 1
        newClips.push({
          id,
          title: cleanText.length > 26 ? `${cleanText.slice(0, 26)}…` : cleanText,
          text: cleanText,
          textStyle: getDefaultTextStyle(preset.id),
          textAnimation: getDefaultTextAnimation(preset.id),
          start,
          duration,
          color: 'violet',
          thumbnail: 'text-overlay',
          kind: 'video',
          transform: { x: state.sequence.width / 2, y: state.sequence.height / 2, scaleX: 100, scaleY: 100, rotation: 0 },
          uniformScale: true,
          opacity: 100,
          blendMode: 'normal',
          volume: 100,
          fadeIn: 0,
          fadeOut: 0,
          keyframes: [],
        })
      }
      if (!newClips.length) return state

      // Sort and sanitize durations to eliminate any overlapping subtitles (SOLAPE)
      const sampleTexts = new Set(TEXT_STYLE_PRESETS.map((p) => p.sampleText.toUpperCase()))
      const frameDelta = 1 / fps
      const baseTrackClips = options?.replaceExisting
        ? []
        : (tracks.find((t) => t.id === subTrack!.id)?.clips.filter((c) => !newClips.some((nc) => nc.id === c.id)) ?? [])
      const combinedClips = [...baseTrackClips, ...newClips]
      combinedClips.sort((a, b) => a.start - b.start)

      for (let i = 0; i < combinedClips.length - 1; i++) {
        let cur = combinedClips[i]
        let nxt = combinedClips[i + 1]
        if (nxt.start < cur.start + frameDelta) {
          nxt = { ...nxt, start: cur.start + frameDelta }
          combinedClips[i + 1] = nxt
        }
        if (cur.start + cur.duration > nxt.start) {
          const maxDur = Math.max(frameDelta, nxt.start - cur.start)
          cur = { ...cur, duration: state.snapToFrames ? Math.round(maxDur * fps) / fps : maxDur }
          combinedClips[i] = cur
        }
      }

      tracks = tracks
        .map((t) => {
          if (t.id === subTrack!.id) {
            return { ...t, clips: combinedClips }
          }
          if (options?.replaceExisting) {
            // Also clean up any single sample placeholder text clips on auxiliary text tracks
            return {
              ...t,
              clips: t.clips.filter(
                (c) => !(c.text && sampleTexts.has(c.text.trim().toUpperCase())),
              ),
            }
          }
          return t
        })
        .filter((t) => t.id === 'v1' || t.id === 'a1' || t.id === subTrack!.id || t.clips.length > 0)
      return { ...commit(state, { tracks }), selectedClipId: lastId || state.selectedClipId, selectedMediaId: null }
    })
    return added
  },
  setTranscript: (entries) => set({
    transcript: entries
      .filter((entry) => entry.text.trim() && Number.isFinite(entry.start) && entry.duration > 0)
      .map((entry) => ({ ...entry, text: entry.text.trim() }))
      .sort((a, b) => a.start - b.start),
  }),
  setSilenceSuggestions: (entries) => set({ silenceSuggestions: entries.map((entry) => ({ ...entry })) }),
  clearAllSubtitles: () => {
    let count = 0
    set((state) => {
      const tracks = state.tracks.map((track) => {
        if (state.lockedTracks.includes(track.id)) return track
        const remainingClips = track.clips.filter((clip) => {
          const isSubtitle =
            clip.text !== undefined ||
            clip.thumbnail === 'text-overlay' ||
            (track.name.toLowerCase().includes('sub') && clip.sourceAssetId === undefined)
          if (isSubtitle) {
            count += 1
            return false
          }
          return true
        })
        return remainingClips.length === track.clips.length
          ? track
          : { ...track, clips: remainingClips }
      })
      if (count === 0) return state
      return {
        ...commit(state, { tracks }),
        selectedClipId: state.selectedClipId && !tracks.some((t) => t.clips.some((c) => c.id === state.selectedClipId)) ? '' : state.selectedClipId,
      }
    })
    return count
  },
  applyPresetToAllSubtitles: (presetId) => {
    let updated = 0
    set((state) => {
      const preset = getTextPreset(presetId)
      const nextStyle = getDefaultTextStyle(preset.id)
      const nextAnim = getDefaultTextAnimation(preset.id)
      const tracks = state.tracks.map((track) => {
        if (state.lockedTracks.includes(track.id)) return track
        const isSubOrTextTrack =
          track.name.toLowerCase().includes('sub') || track.name.toLowerCase().includes('texto')
        if (!isSubOrTextTrack && !track.clips.some((c) => c.text !== undefined)) return track
        let trackChanged = false
        const clips = track.clips.map((clip) => {
          if (clip.text === undefined && clip.thumbnail !== 'text-overlay') return clip
          updated += 1
          trackChanged = true
          return {
            ...clip,
            textStyle: { ...nextStyle, positionY: clip.textStyle?.positionY ?? nextStyle.positionY },
            textAnimation: { ...nextAnim },
          }
        })
        return trackChanged ? { ...track, clips } : track
      })
      return updated > 0 ? commit(state, { tracks }) : state
    })
    return updated
  },
  calibrateAllSubtitles: (sourceClipId) => {
    let updated = 0
    set((state) => {
      const sourceClip = state.tracks.flatMap((t) => t.clips).find((c) => c.id === sourceClipId)
      if (!sourceClip || (sourceClip.text === undefined && sourceClip.thumbnail !== 'text-overlay')) {
        return state
      }
      const tracks = state.tracks.map((track) => {
        if (state.lockedTracks.includes(track.id)) return track
        let trackChanged = false
        const clips = track.clips.map((clip) => {
          if (clip.text === undefined && clip.thumbnail !== 'text-overlay') return clip
          updated += 1
          trackChanged = true
          return {
            ...clip,
            opacity: sourceClip.opacity ?? clip.opacity,
            transform: sourceClip.transform ? { ...sourceClip.transform } : clip.transform,
            textStyle: sourceClip.textStyle ? { ...sourceClip.textStyle } : clip.textStyle,
            textAnimation: sourceClip.textAnimation ? { ...sourceClip.textAnimation } : clip.textAnimation,
          }
        })
        return trackChanged ? { ...track, clips } : track
      })
      return updated > 0 ? commit(state, { tracks }) : state
    })
    return updated
  },
  nudgeAllSubtitlesTime: (deltaSeconds) => {
    let updated = 0
    if (!Number.isFinite(deltaSeconds) || Math.abs(deltaSeconds) < 0.001) return 0
    set((state) => {
      const fps = state.sequence.frameRate
      const tracks = state.tracks.map((track) => {
        if (state.lockedTracks.includes(track.id)) return track
        let trackChanged = false
        const clips = track.clips.map((clip) => {
          if (clip.text === undefined && clip.thumbnail !== 'text-overlay') return clip
          updated += 1
          trackChanged = true
          const rawStart = Math.max(0, clip.start + deltaSeconds)
          const nextStart = state.snapToFrames ? Math.round(rawStart * fps) / fps : Math.round(rawStart * 100) / 100
          return {
            ...clip,
            start: nextStart,
          }
        })
        return trackChanged ? { ...track, clips } : track
      })
      return updated > 0 ? commit(state, { tracks }) : state
    })
    return updated
  },
  autoGenerateSubtitles: (presetId = 'hormozi-karaoke', customScript) => {
    const state = get()
    const mediaClips = state.tracks
      .flatMap((t) => t.clips.filter((c) => c.text === undefined && c.thumbnail !== 'text-overlay'))
      .sort((a, b) => a.start - b.start)
    const totalSeqDuration = Math.max(
      9,
      ...mediaClips.map((c) => c.start + c.duration),
    )
    if (customScript?.trim()) {
      const lines = customScript
        .split(/\r?\n|(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
      const sliceDur = Math.max(1.8, Math.min(3.4, totalSeqDuration / Math.max(1, lines.length)))
      const entries: SubtitleEntryInput[] = lines.map((line, idx) => ({
        text: line,
        start: Math.round(idx * sliceDur * 100) / 100,
        duration: Math.round((sliceDur - 0.08) * 100) / 100,
        presetId,
      }))
      return get().addSubtitleSequence(entries, { replaceExisting: true })
    }

    const primaryTitle = (mediaClips[0]?.title || state.projectName || 'Secuencia')
      .replace(/\.[a-z0-9]{2,4}$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim()
    const segmentStep = 2.6
    const segmentCount = Math.max(4, Math.round(totalSeqDuration / segmentStep))
    const actualStep = totalSeqDuration / segmentCount
    const defaultPool = [
      primaryTitle.toUpperCase(),
      'Cada plano construye el pulso narrativo de la escena',
      'El sonido marca la entrada de cada transición visual',
      'La atmósfera se desarrolla siguiendo la cadencia de la voz',
      'Observa cómo cambia la tensión en este punto del relato',
      'Un corte limpio mantiene la atención en el mensaje central',
      'La progresión visual acompaña el ritmo de la locución',
      'Cada pausa en el audio respira antes de la siguiente idea',
    ]
    const entries: SubtitleEntryInput[] = Array.from({ length: segmentCount }, (_, idx) => ({
      text: defaultPool[idx % defaultPool.length],
      start: Math.round(idx * actualStep * 100) / 100,
      duration: Math.round(Math.max(0.8, actualStep - 0.08) * 100) / 100,
      presetId,
    }))
    return get().addSubtitleSequence(entries, { replaceExisting: true })
  },
  updateClip: (clipId, changes) => set((state) => {
    const owner = state.tracks.find((track) => track.clips.some((clip) => clip.id === clipId))
    if (!owner || state.lockedTracks.includes(owner.id)) return state
    const existing = owner.clips.find((clip) => clip.id === clipId)
    if (!existing) return state
    const nextTitle =
      changes.text !== undefined && changes.title === undefined
        ? changes.text.trim().slice(0, 26) || existing.title
        : (changes.title ?? existing.title)
    const nextClip: Clip = {
      ...existing,
      ...changes,
      title: nextTitle,
      transform: changes.transform ? { ...changes.transform } : existing.transform,
      textStyle: changes.textStyle ? { ...changes.textStyle } : existing.textStyle,
      textAnimation: changes.textAnimation ? { ...changes.textAnimation } : existing.textAnimation,
    }
    if (valuesEqual(existing, nextClip)) return state
    const tracks = state.tracks.map((track) =>
      track.id !== owner.id
        ? track
        : { ...track, clips: track.clips.map((clip) => (clip.id === clipId ? nextClip : clip)) },
    )
    return commit(state, { tracks }, `clip:${clipId}:${Object.keys(changes).sort().join(',')}`)
  }),
  addAdjustmentLayer: (start, duration) => {
    let clipId = ''
    set((state) => {
      let tracks = state.tracks
      let targetTrack = tracks.find((track) => track.kind === 'video' && (track.name.toLowerCase().includes('efecto') || track.name.toLowerCase().includes('fx')) && !state.lockedTracks.includes(track.id))
      if (!targetTrack) {
        let num = 1
        while (tracks.some((track) => track.id === `fx${num}`)) num += 1
        targetTrack = {
          id: `fx${num}`,
          name: num === 1 ? 'Efectos' : `Efectos ${String(num).padStart(2, '0')}`,
          kind: 'video',
          clips: [],
        }
        tracks = [targetTrack, ...tracks]
      }

      clipId = `c${nextClip++}`
      while (tracks.some((t) => t.clips.some((c) => c.id === clipId))) clipId = `c${nextClip++}`

      const startPos = start ?? state.playhead
      const dur = duration ?? 5.0

      const newClip: Clip = {
        id: clipId,
        title: 'Capa FX',
        start: startPos,
        duration: dur,
        color: 'bg-violet-600',
        thumbnail: 'adjustment-layer',
        kind: 'adjustment',
        effects: [],
      }

      const updatedTracks = tracks.map((t) =>
        t.id === targetTrack!.id ? { ...t, clips: [...t.clips, newClip] } : t,
      )

      return {
        ...commit(state, { tracks: updatedTracks }),
        selectedClipId: clipId,
        selectedMediaId: null,
      }
    })
    return clipId
  },
  freezeFrame: (clipId, atTime, duration = 3.0) => {
    let frozenId: string | null = null
    set((state) => {
      const track = state.tracks.find((t) => t.clips.some((c) => c.id === clipId))
      const clip = track?.clips.find((c) => c.id === clipId)
      if (!track || !clip || state.lockedTracks.includes(track.id)) return state

      const fps = state.sequence.frameRate
      const splitTime = atTime ?? state.playhead
      const boundedTime = Math.max(clip.start, Math.min(clip.start + clip.duration, splitTime))
      const localOffset = boundedTime - clip.start
      const freezeSourceTime = localOffset * (clip.speed ?? 1.0)

      frozenId = `c${nextClip++}`
      while (state.tracks.some((t) => t.clips.some((c) => c.id === frozenId))) frozenId = `c${nextClip++}`

      const frozenClip: Clip = {
        ...clip,
        id: frozenId,
        title: `${clip.title} (Congelado)`,
        start: boundedTime,
        duration,
        freezeTime: freezeSourceTime,
      }

      const updatedClips: Clip[] = []
      for (const c of track.clips) {
        if (c.id === clipId) {
          if (localOffset > 1 / fps) {
            updatedClips.push({ ...c, duration: localOffset })
          }
          updatedClips.push(frozenClip)
          const remaining = c.duration - localOffset
          if (remaining > 1 / fps) {
            let rightId = `c${nextClip++}`
            while (state.tracks.some((t) => t.clips.some((candidate) => candidate.id === rightId))) rightId = `c${nextClip++}`
            updatedClips.push({
              ...c,
              id: rightId,
              start: boundedTime + duration,
              duration: remaining,
            })
          }
        } else if (c.start >= boundedTime) {
          updatedClips.push({ ...c, start: c.start + duration })
        } else {
          updatedClips.push(c)
        }
      }

      const tracks = state.tracks.map((t) =>
        t.id === track.id ? { ...t, clips: updatedClips } : t,
      )

      return {
        ...commit(state, { tracks }),
        selectedClipId: frozenId!,
      }
    })
    return frozenId
  },
  moveClip: (clipId, start, duration) => set((state) => {
    const owner = state.tracks.find((track) => track.clips.some((clip) => clip.id === clipId))
    if (!owner || state.lockedTracks.includes(owner.id)) return state
    const existing = owner.clips.find((clip) => clip.id === clipId)
    if (!existing) return state
    const nextStart = Math.max(0, start)
    const nextDuration = duration === undefined ? existing.duration : Math.max(1 / state.sequence.frameRate, duration)
    if (nextStart === existing.start && nextDuration === existing.duration) return state
    const tracks = state.tracks.map((track) =>
      track.id !== owner.id
        ? track
        : { ...track, clips: track.clips.map((clip) => clip.id === clipId ? { ...clip, start: nextStart, ...(duration === undefined ? {} : { duration: nextDuration }) } : clip) },
    )
    return commit(state, { tracks })
  }),
  moveClipToNewTrack: (clipId) => set((state) => {
    const source = state.tracks.find((track) => track.clips.some((clip) => clip.id === clipId))
    const clip = source?.clips.find((item) => item.id === clipId)
    if (!source || !clip || state.lockedTracks.includes(source.id)) return state
    const prefix = source.kind === 'video' ? 'v' : 'a'
    let number = state.tracks.filter((track) => track.kind === source.kind).length + 1
    while (state.tracks.some((track) => track.id === `${prefix}${number}`)) number += 1
    const newTrack: Track = { id: `${prefix}${number}`, name: `${source.kind === 'video' ? 'Video' : 'Audio'} ${String(number).padStart(2, '0')}`, kind: source.kind, clips: [clip] }
    const tracks = state.tracks.map((track) => track.id === source.id ? { ...track, clips: track.clips.filter((item) => item.id !== clipId) } : track)
    return { ...commit(state, { tracks: [...tracks, newTrack] }), selectedClipId: clipId }
  }),
  splitClip: (clipId, time) => set((state) => {
    const track = state.tracks.find((item) => item.clips.some((clip) => clip.id === clipId))
    const clip = track?.clips.find((item) => item.id === clipId)
    if (!track || !clip || state.lockedTracks.includes(track.id)) return state
    const fps = state.sequence.frameRate
    const splitAt = Math.floor(time * fps) / fps
    const offset = splitAt - clip.start
    if (offset < 1 / fps || offset > clip.duration - 1 / fps) return state
    let rightId = `c${nextClip++}`
    while (state.tracks.some((item) => item.clips.some((candidate) => candidate.id === rightId))) rightId = `c${nextClip++}`
    const right: Clip = { ...clip, id: rightId, start: splitAt, duration: clip.duration - offset }
    const tracks = state.tracks.map((item) => item.id === track.id ? { ...item, clips: item.clips.flatMap((candidate) => candidate.id === clipId ? [{ ...candidate, duration: offset }, right] : [candidate]) } : item)
    return { ...commit(state, { tracks }), selectedClipId: right.id }
  }),
  splitClipRange: (clipId, start, end) => {
    let removedDuration = 0
    set((state) => {
      const track = state.tracks.find((item) => item.clips.some((clip) => clip.id === clipId))
      const clip = track?.clips.find((item) => item.id === clipId)
      if (!track || !clip || state.lockedTracks.includes(track.id)) return state
      const fps = state.sequence.frameRate
      const from = Math.max(clip.start, Math.floor(start * fps) / fps)
      const to = Math.min(clip.start + clip.duration, Math.ceil(end * fps) / fps)
      if (to - from < 1 / fps) return state
      if (state.tracks.some((item) => item.clips.some((candidate) => candidate.start < to && candidate.start + candidate.duration > from && state.lockedTracks.includes(item.id)))) return state
      const pieces: Clip[] = []
      if (from - clip.start >= 1 / fps) pieces.push({ ...clip, duration: from - clip.start, keyframes: clip.keyframes?.filter((frame) => frame.time < from - clip.start) })
      if (clip.start + clip.duration - to >= 1 / fps) {
        const rightId = `c${nextClip++}`
        const sourceAdvance = (to - clip.start) * (clip.speed ?? 1)
        const keyframes = clip.keyframes?.filter((frame) => frame.time >= to - clip.start).map((frame) => ({ ...frame, time: frame.time - (to - clip.start) }))
        pieces.push({ ...clip, id: rightId, start: from, duration: clip.start + clip.duration - to, offset: (clip.offset ?? 0) + sourceAdvance, freezeTime: clip.freezeTime !== undefined ? clip.freezeTime + sourceAdvance : undefined, keyframes })
      }
      const tracks = state.tracks.map((item) => ({ ...item, clips: item.clips.flatMap((candidate) => {
        if (item.id === track.id && candidate.id === clipId) return pieces
        const removeDuration = to - from
        if (candidate.start >= to) {
          const delta = removeDuration
          const keyframes = candidate.keyframes?.map((frame) => ({ ...frame, time: frame.time + delta }))
          return [{ ...candidate, start: candidate.start - delta, keyframes }]
        }
        if (candidate.start < from && candidate.start + candidate.duration > to) {
          const leftDuration = from - candidate.start
          const rightDuration = candidate.start + candidate.duration - to
          const rightId = `c${nextClip++}`
          const rightKeyframes = candidate.keyframes?.filter((frame) => frame.time >= to - candidate.start).map((frame) => ({ ...frame, time: frame.time - removeDuration }))
          return [
            { ...candidate, duration: leftDuration, keyframes: candidate.keyframes?.filter((frame) => frame.time < from - candidate.start) },
            { ...candidate, id: rightId, start: from, duration: rightDuration, offset: (candidate.offset ?? 0) + (to - candidate.start) * (candidate.speed ?? 1), keyframes: rightKeyframes },
          ]
        }
        if (candidate.start < to && candidate.start + candidate.duration > to) {
          return [{ ...candidate, duration: candidate.duration - removeDuration, offset: (candidate.offset ?? 0) + removeDuration * (candidate.speed ?? 1) }]
        }
        if (candidate.start < from && candidate.start + candidate.duration > from) return [{ ...candidate, duration: candidate.duration - removeDuration }]
        return [candidate]
      }) }))
      removedDuration = to - from
      const transcript = state.transcript.flatMap((cue) => {
        if (cue.start + cue.duration <= from) return [cue]
        if (cue.start >= to) return [{ ...cue, start: cue.start - removedDuration }]
        if (cue.start < from && cue.start + cue.duration > to) return [{ ...cue, duration: cue.duration - removedDuration }]
        if (cue.start < from) return [{ ...cue, duration: from - cue.start }]
        if (cue.start + cue.duration > to) return [{ ...cue, start: from, duration: cue.start + cue.duration - to }]
        return []
      })
      const silenceSuggestions = state.silenceSuggestions.flatMap((suggestion) => {
        if (suggestion.id === `${clipId}-pause-${Math.round((from - clip.start) * 100)}` || (suggestion.clipId === clipId && suggestion.start >= from && suggestion.end <= to)) return []
        if (suggestion.start >= to) return [{ ...suggestion, start: suggestion.start - removedDuration, end: suggestion.end - removedDuration }]
        if (suggestion.start < from && suggestion.end > to) return [{ ...suggestion, end: suggestion.end - removedDuration, duration: suggestion.duration - removedDuration }]
        if (suggestion.start < from && suggestion.end > from) return [{ ...suggestion, end: from, duration: from - suggestion.start }]
        if (suggestion.start < to && suggestion.end > to) return [{ ...suggestion, start: from, end: suggestion.end - removedDuration, duration: suggestion.end - to }]
        return [suggestion]
      })
      return { ...commit(state, { tracks }), transcript, silenceSuggestions, selectedClipId: pieces.at(-1)?.id ?? '' }
    })
    return removedDuration
  },
  deleteClip: (clipId) => set((state) => {
    const owner = state.tracks.find((track) => track.clips.some((clip) => clip.id === clipId))
    if (!owner || state.lockedTracks.includes(owner.id)) return state
    const tracks = state.tracks.map((track) => track.id !== owner.id ? track : { ...track, clips: track.clips.filter((clip) => clip.id !== clipId) })
    const nextSelectedIds = state.selectedClipIds.filter((id) => id !== clipId)
    return {
      ...commit(state, { tracks }),
      selectedClipId: state.selectedClipId === clipId ? (nextSelectedIds[0] ?? '') : state.selectedClipId,
      selectedClipIds: nextSelectedIds,
    }
  }),
  duplicateClip: (clipId) => {
    let duplicatedId = ''
    set((state) => {
      const owner = state.tracks.find((track) => track.clips.some((clip) => clip.id === clipId))
      const sourceClip = owner?.clips.find((clip) => clip.id === clipId)
      if (!owner || !sourceClip || state.lockedTracks.includes(owner.id)) return state
      let newId = `c${nextClip++}`
      while (state.tracks.some((track) => track.clips.some((item) => item.id === newId))) newId = `c${nextClip++}`
      duplicatedId = newId
      const rawStart = sourceClip.start + sourceClip.duration
      const start = state.snapToFrames ? Math.round(rawStart * state.sequence.frameRate) / state.sequence.frameRate : rawStart
      const shift = start - sourceClip.start
      const copy: Clip = {
        ...sourceClip,
        id: newId,
        start,
        transform: sourceClip.transform ? { ...sourceClip.transform } : undefined,
        textStyle: sourceClip.textStyle ? { ...sourceClip.textStyle } : undefined,
        textAnimation: sourceClip.textAnimation ? { ...sourceClip.textAnimation } : undefined,
        keyframes: sourceClip.keyframes?.map((kf) => ({ ...kf, time: Math.round((kf.time + shift) * 1000) / 1000 })),
      }
      const tracks = state.tracks.map((track) => track.id === owner.id ? { ...track, clips: [...track.clips, copy] } : track)
      return { ...commit(state, { tracks }), selectedClipId: newId }
    })
    return duplicatedId
  },
  ripplePackTrack: (trackId) => {
    let movedCount = 0
    set((state) => {
      const fps = state.sequence.frameRate
      const tracks = state.tracks.map((track) => {
        if (state.lockedTracks.includes(track.id)) return track
        if (trackId && track.id !== trackId) return track
        if (!track.clips.length) return track
        let cursor = 0
        let trackMoved = false
        const sorted = [...track.clips].sort((a, b) => a.start - b.start)
        const packed = sorted.map((clip) => {
          const nextStart = state.snapToFrames ? Math.round(cursor * fps) / fps : cursor
          const delta = nextStart - clip.start
          cursor = nextStart + clip.duration
          if (Math.abs(delta) <= 0.001) return clip
          movedCount += 1
          trackMoved = true
          return {
            ...clip,
            start: nextStart,
            keyframes: clip.keyframes?.map((kf) => ({ ...kf, time: Math.max(0, Math.round((kf.time + delta) * 1000) / 1000) })),
          }
        })
        return trackMoved ? { ...track, clips: packed } : track
      })
      return movedCount > 0 ? commit(state, { tracks }) : state
    })
    return movedCount
  },
  autoAudioBalance: () => {
    let updatedCount = 0
    set((state) => {
      const audioTracks = state.tracks.filter((t) => t.kind === 'audio')
      const tracks = state.tracks.map((track) => {
        if (state.lockedTracks.includes(track.id) || !track.clips.length) return track
        const isSecondaryAudio = track.kind === 'audio' && audioTracks.findIndex((t) => t.id === track.id) > 0
        const targetVol = track.kind === 'audio' ? (isSecondaryAudio ? 68 : 96) : 100
        let trackChanged = false
        const clips = track.clips.map((clip) => {
          const fade = Math.min(0.4, Math.max(0.1, Math.round(clip.duration * 0.12 * 10) / 10))
          if (clip.volume === targetVol && clip.fadeIn === fade && clip.fadeOut === fade) return clip
          updatedCount += 1
          trackChanged = true
          return { ...clip, volume: targetVol, fadeIn: fade, fadeOut: fade }
        })
        return trackChanged ? { ...track, clips } : track
      })
      return updatedCount > 0 ? commit(state, { tracks }) : state
    })
    return updatedCount
  },
  autoSceneMarkers: () => {
    let addedCount = 0
    set((state) => {
      const fps = state.sequence.frameRate
      const cutTimes = new Set<number>()
      for (const track of state.tracks) {
        if (track.kind !== 'video') continue
        for (const clip of track.clips) {
          const start = state.snapToFrames ? Math.round(clip.start * fps) / fps : clip.start
          cutTimes.add(Math.round(start * 100) / 100)
        }
      }
      const existingTimes = new Set(state.markers.map((m) => Math.round(m.time * 100) / 100))
      const sortedCuts = [...cutTimes].sort((a, b) => a - b).filter((time) => !existingTimes.has(time))
      if (!sortedCuts.length) return state
      const newMarkers: TimelineMarker[] = sortedCuts.map((time, idx) => {
        let number = nextMarker++
        while (state.markers.some((item) => item.id === `m${number}`) || idx < 0) number = nextMarker++
        const label = time === 0 ? 'Inicio' : `Escena ${String(idx + 1).padStart(2, '0')}`
        addedCount += 1
        return { id: `m${number}`, time, label }
      })
      return commit(state, { markers: [...state.markers, ...newMarkers] })
    })
    return addedCount
  },
  addMarker: (time, customLabel) => set((state) => {
    let number = nextMarker++
    while (state.markers.some((item) => item.id === `m${number}`)) number = nextMarker++
    const markerTime = state.snapToFrames ? Math.round(Math.max(0, time) * state.sequence.frameRate) / state.sequence.frameRate : Math.max(0, time)
    const marker: TimelineMarker = { id: `m${number}`, time: markerTime, label: customLabel || `Marker ${number}` }
    return commit(state, { markers: [...state.markers, marker] })
  }),
  removeMarker: (markerId) => set((state) => {
    const markers = state.markers.filter((marker) => marker.id !== markerId)
    return markers.length === state.markers.length ? state : commit(state, { markers })
  }),
  toggleSnap: () => set((state) => commit(state, { snapToFrames: !state.snapToFrames })),
  addTrack: (kind) => set((state) => {
    const prefix = kind === 'video' ? 'v' : 'a'
    let number = state.tracks.filter((track) => track.kind === kind).length + 1
    while (state.tracks.some((track) => track.id === `${prefix}${number}`)) number += 1
    const track: Track = { id: `${prefix}${number}`, name: `${kind === 'video' ? 'Video' : 'Audio'} ${String(number).padStart(2, '0')}`, kind, clips: [] }
    return commit(state, { tracks: [...state.tracks, track] })
  }),
  toggleMute: (id) => set((state) => commit(state, { mutedTracks: state.mutedTracks.includes(id) ? state.mutedTracks.filter((trackId) => trackId !== id) : [...state.mutedTracks, id] })),
  toggleLock: (id) => set((state) => commit(state, { lockedTracks: state.lockedTracks.includes(id) ? state.lockedTracks.filter((trackId) => trackId !== id) : [...state.lockedTracks, id] })),
  undo: () => set((state) => {
    lastHistoryGroup = null
    const previous = state.past.at(-1)
    return previous ? { ...applySnapshot(previous), past: state.past.slice(0, -1), future: [snapshot(state), ...state.future] } : state
  }),
  redo: () => set((state) => {
    lastHistoryGroup = null
    const next = state.future[0]
    return next ? { ...applySnapshot(next), past: [...state.past, snapshot(state)], future: state.future.slice(1) } : state
  }),
  runTransaction: (fn) => {
    const isOutermost = transactionDepth === 0
    if (isOutermost) {
      transactionBaseSnapshot = snapshot(get())
    }
    transactionDepth += 1
    try {
      return fn()
    } finally {
      transactionDepth -= 1
      if (isOutermost && transactionBaseSnapshot) {
        const base = transactionBaseSnapshot
        transactionBaseSnapshot = null
        const current = get()
        const after = snapshot(current)
        if (!valuesEqual(base, after)) {
          lastHistoryGroup = null
          set({ past: [...current.past.slice(-49), base], future: [] })
        }
      }
    }
  },
  loadProject: (project) => set({
    projectName: project.projectName,
    sequence: { ...project.sequence },
    tracks: copyTracks(project.tracks),
    assets: project.assets.map((asset) => ({ ...asset })),
    markers: copyMarkers(project.markers),
    transcript: (project.transcript ?? []).map((cue) => ({ ...cue })),
    silenceSuggestions: (project.silenceSuggestions ?? []).map((entry) => ({ ...entry })),
    snapToFrames: project.snapToFrames ?? true,
    mutedTracks: [...(project.mutedTracks ?? [])],
    lockedTracks: [...(project.lockedTracks ?? [])],
    selectedClipId: '',
    selectedMediaId: null,
    playhead: 0,
    playing: false,
    past: [],
    future: [],
  }),
  resetProject: () => set({
    projectName: 'Sin título',
    sequence: { width: 1920, height: 1080, frameRate: 24 },
    tracks: emptyTracks(),
    assets: [],
    markers: [],
    transcript: [],
    silenceSuggestions: [],
    selectedClipId: '',
    selectedMediaId: null,
    playhead: 0,
    playing: false,
    past: [],
    future: [],
  }),
}))

// Keep usePlayheadStore in sync when editor-store playhead is set directly (loadProject, resetProject, tests).
useEditorStore.subscribe((state, prevState) => {
  if (state.playhead !== prevState.playhead && state.playhead !== usePlayheadStore.getState().time) {
    usePlayheadStore.getState().seek(state.playhead)
  }
})

