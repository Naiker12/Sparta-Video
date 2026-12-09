import { useCallback, useEffect, useRef } from 'react'

export interface StreamBufferHandle {
  push: (delta: string) => void
  flushNow: () => void
  reset: () => void
}

/**
 * Batches high-frequency streaming text/reasoning deltas into at most one
 * callback per animation frame (`requestAnimationFrame`) so React only
 * re-renders the active message at display refresh rate.
 */
export function useStreamBuffer(onFlush: (chunk: string) => void): StreamBufferHandle {
  const bufRef = useRef('')
  const rafRef = useRef<number | null>(null)
  const onFlushRef = useRef(onFlush)

  useEffect(() => {
    onFlushRef.current = onFlush
  }, [onFlush])

  const flushNow = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (bufRef.current.length > 0) {
      const chunk = bufRef.current
      bufRef.current = ''
      onFlushRef.current(chunk)
    }
  }, [])

  const reset = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    bufRef.current = ''
  }, [])

  const push = useCallback((delta: string) => {
    if (!delta) return
    bufRef.current += delta
    if (rafRef.current !== null) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      if (bufRef.current.length > 0) {
        const chunk = bufRef.current
        bufRef.current = ''
        onFlushRef.current(chunk)
      }
    })
  }, [])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [])

  return { push, flushNow, reset }
}
