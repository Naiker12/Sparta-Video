export interface ActiveAudioCallbacks {
  onProgress?: (ratio: number, currentSeconds: number) => void
  onEnded?: () => void
  onPause?: () => void
}

interface ActiveSession {
  id: string
  audio: HTMLAudioElement
  callbacks: ActiveAudioCallbacks
}

let activeSession: ActiveSession | null = null

function releaseSession(session: ActiveSession, notifyPause: boolean) {
  session.audio.pause()
  session.audio.removeAttribute('src')
  session.audio.load()
  if (notifyPause) {
    session.callbacks.onPause?.()
  }
}

/**
 * Ensures at most one `<audio>` element is active across the entire chat.
 * Playing a new card pauses and releases the previous `<audio>` instance immediately.
 */
export function playChatAudio(id: string, src: string, callbacks: ActiveAudioCallbacks): void {
  if (activeSession) {
    const prev = activeSession
    activeSession = null
    releaseSession(prev, prev.id !== id)
  }

  const audio = new Audio()
  audio.preload = 'metadata'
  audio.src = src

  const session: ActiveSession = { id, audio, callbacks }
  activeSession = session

  audio.ontimeupdate = () => {
    if (activeSession !== session) return
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0
    const ratio = dur > 0 ? Math.min(1, Math.max(0, audio.currentTime / dur)) : 0
    callbacks.onProgress?.(ratio, audio.currentTime)
  }

  audio.onended = () => {
    if (activeSession !== session) return
    activeSession = null
    releaseSession(session, false)
    callbacks.onProgress?.(0, 0)
    callbacks.onEnded?.()
  }

  audio.onerror = () => {
    if (activeSession !== session) return
    activeSession = null
    releaseSession(session, false)
    callbacks.onPause?.()
  }

  void audio.play().catch(() => {
    if (activeSession === session) {
      activeSession = null
      releaseSession(session, true)
    }
  })
}

export function seekChatAudio(id: string, ratio: number): void {
  if (!activeSession || activeSession.id !== id) return
  const dur = activeSession.audio.duration
  if (Number.isFinite(dur) && dur > 0) {
    activeSession.audio.currentTime = Math.min(dur, Math.max(0, ratio * dur))
  }
}

export function stopChatAudio(id?: string): void {
  if (!activeSession) return
  if (id && activeSession.id !== id) return
  const prev = activeSession
  activeSession = null
  releaseSession(prev, true)
}

export function getActiveChatAudioId(): string | null {
  return activeSession?.id ?? null
}
