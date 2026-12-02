import { create } from 'zustand'

export interface PlayheadState {
  time: number
  /** Incremented only on explicit seeks or pause sync, never on RAF playback ticks. */
  seekVersion: number
  /** High-frequency playback tick (does not touch editor-store or seekVersion). */
  tick: (time: number) => void
  /** Explicit user or programmatic seek. */
  seek: (time: number) => void
}

export const usePlayheadStore = create<PlayheadState>((set) => ({
  time: 0,
  seekVersion: 0,
  tick: (time) => {
    const next = Math.max(0, time)
    set((state) => (state.time === next ? state : { time: next }))
  },
  seek: (time) => {
    const next = Math.max(0, time)
    set((state) => ({ time: next, seekVersion: state.seekVersion + 1 }))
  },
}))
