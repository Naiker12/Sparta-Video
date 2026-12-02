import { useCallback, useEffect, useRef } from 'react'
import { TimelineAudioEngine } from '../services/audio-playback'
import { useEditorStore } from '../editor-store'
import { usePlayheadStore } from '../playback/playhead-store'
import type { MediaItem, Track } from '../model'

interface UsePlaybackClockOptions {
  playing: boolean
  effectiveDuration: number
  frameRate: number
  tracks: Track[]
  assets: MediaItem[]
  mutedTracks: string[]
  setPlayhead: (time: number) => void
  setPlaying: (playing: boolean) => void
}

function getActiveAudioClipKey(time: number, tracks: Track[], mutedTracks: string[]): string {
  let key = ''
  for (const track of tracks) {
    if (track.kind !== 'audio' || mutedTracks.includes(track.id)) continue
    for (const clip of track.clips) {
      if (time >= clip.start && time < clip.start + clip.duration && clip.sourceAssetId) {
        key += `${clip.id}|`
      }
    }
  }
  return key
}

export function usePlaybackClock({
  playing,
  effectiveDuration,
  frameRate,
  tracks,
  assets,
  mutedTracks,
  setPlayhead,
  setPlaying,
}: UsePlaybackClockOptions) {
  const audioEngineRef = useRef<TimelineAudioEngine | null>(null)
  const seekVersion = usePlayheadStore((state) => state.seekVersion)
  const wasPlayingRef = useRef(false)

  // Sync final playhead back to editor-store when pausing
  useEffect(() => {
    if (wasPlayingRef.current && !playing) {
      const current = usePlayheadStore.getState().time
      usePlayheadStore.getState().seek(current)
      useEditorStore.setState({ playhead: current })
    }
    wasPlayingRef.current = playing
  }, [playing])

  useEffect(() => {
    if (!playing || effectiveDuration <= 0) return
    let lastFrameAt = performance.now()
    let animationFrame = 0
    const advance = (now: number) => {
      const elapsed = (now - lastFrameAt) / 1000
      if (elapsed < 1 / frameRate) {
        animationFrame = requestAnimationFrame(advance)
        return
      }
      lastFrameAt = now
      const next = usePlayheadStore.getState().time + elapsed
      if (next >= effectiveDuration) {
        setPlayhead(effectiveDuration)
        setPlaying(false)
        return
      }
      usePlayheadStore.getState().tick(next)
      animationFrame = requestAnimationFrame(advance)
    }
    animationFrame = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(animationFrame)
  }, [playing, effectiveDuration, frameRate, setPlayhead, setPlaying])

  // Sync audio only on play/pause, track/asset/mute changes, explicit seeks, or active audio clip boundary crossings
  useEffect(() => {
    if (!audioEngineRef.current) audioEngineRef.current = new TimelineAudioEngine()
    const engine = audioEngineRef.current
    const initialTime = usePlayheadStore.getState().time
    let lastAudioKey = playing ? getActiveAudioClipKey(initialTime, tracks, mutedTracks) : ''
    void engine.sync(initialTime, playing, tracks, assets, mutedTracks)

    const unsubscribe = playing
      ? usePlayheadStore.subscribe((state) => {
          const nextKey = getActiveAudioClipKey(state.time, tracks, mutedTracks)
          if (nextKey !== lastAudioKey) {
            lastAudioKey = nextKey
            void engine.sync(state.time, true, tracks, assets, mutedTracks)
          }
        })
      : undefined

    return () => {
      unsubscribe?.()
      engine.pauseAll()
    }
  }, [seekVersion, playing, tracks, assets, mutedTracks])

  useEffect(() => {
    return () => {
      audioEngineRef.current?.destroy()
    }
  }, [])

  const togglePlayback = useCallback(() => {
    const current = usePlayheadStore.getState().time
    if (!playing && effectiveDuration > 0 && current >= effectiveDuration) {
      setPlayhead(0)
    }
    setPlaying(!playing)
  }, [playing, effectiveDuration, setPlayhead, setPlaying])

  return { togglePlayback }
}

