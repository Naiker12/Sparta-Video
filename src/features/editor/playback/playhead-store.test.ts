import { beforeEach, describe, expect, it } from 'vitest'
import { useEditorStore } from '../editor-store'
import { usePlayheadStore } from './playhead-store'

describe('usePlayheadStore', () => {
  beforeEach(() => {
    useEditorStore.setState({ playhead: 0 })
    usePlayheadStore.setState({ time: 0, seekVersion: 0 })
  })

  it('tick updates time without incrementing seekVersion or touching editor-store', () => {
    usePlayheadStore.getState().tick(1.25)
    expect(usePlayheadStore.getState().time).toBe(1.25)
    expect(usePlayheadStore.getState().seekVersion).toBe(0)
    expect(useEditorStore.getState().playhead).toBe(0)
  })

  it('seek updates time and increments seekVersion', () => {
    usePlayheadStore.getState().seek(4.5)
    expect(usePlayheadStore.getState().time).toBe(4.5)
    expect(usePlayheadStore.getState().seekVersion).toBe(1)
  })

  it('clamps negative values to 0', () => {
    usePlayheadStore.getState().tick(-3)
    expect(usePlayheadStore.getState().time).toBe(0)
    usePlayheadStore.getState().seek(-2)
    expect(usePlayheadStore.getState().time).toBe(0)
  })

  it('mirrors editor-store setPlayhead and setState({ playhead }) into playhead-store', () => {
    useEditorStore.getState().setPlayhead(6.2)
    expect(usePlayheadStore.getState().time).toBe(6.2)
    expect(usePlayheadStore.getState().seekVersion).toBeGreaterThan(0)

    const prevVersion = usePlayheadStore.getState().seekVersion
    useEditorStore.setState({ playhead: 9.4 })
    expect(usePlayheadStore.getState().time).toBe(9.4)
    expect(usePlayheadStore.getState().seekVersion).toBe(prevVersion + 1)
  })
})
