import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  AtSign,
  AudioLines,
  Check,
  ChevronRight,
  Clapperboard,
  Copy,
  LockKeyhole,
  Maximize2,
  MessageSquare,
  Mic2,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  SquarePen,
} from 'lucide-react'
import { IconButton } from './controls'
import { Button } from '../../../shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/ui/card'
import { Marker, MarkerContent, MarkerIcon } from '../../../shared/ui/marker'
import { Spinner } from '../../../shared/ui/spinner'
import { Tooltip } from '../../../shared/ui/tooltip'
import { ProviderLogo } from '../../../shared/ui/provider-logos'
import {
  Message,
  MessageAction,
  MessageActions,
  MessageAvatar,
  MessageContent,
  ModelSelector,
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  Subagent,
  Suggestion,
  Suggestions,
} from '../../../shared/ui/ai-elements'
import { ProposalActionCard, VideoGuideCard } from './AssistantCards'
import { MessageView } from '../../ai-chat/components/MessageView'
import { VirtualizedMessageList } from '../../ai-chat/components/MessageList'
import { SubagentStudioWindow, type SubagentCardModel } from '../../ai-chat/components/SubagentStudioWindow'
import { ExportCard } from '../../ai-chat/components/parts/QueuePart'
import { getVisibleAssistantText } from '../../ai-chat/components/parts/markdown'
import { startAgentRun } from '../../ai-chat/hooks/useAgentRun'
import { useStreamBuffer } from '../../ai-chat/hooks/useStreamBuffer'
import { useAIChatStore } from '../../ai-chat/store/chat.store'
import { selectActiveRun } from '../../ai-chat/store/selectors'
import { chatEntryToMessage, messageToChatEntry, type MessagePart, type ProductionOptions } from '../../ai-chat/types'
import {
  CHAT_MEMORY_WINDOW,
  deleteThreadFromDb,
  loadThreadMessagesPage,
  saveThreadMessagesToDb,
} from '../../ai-chat/services/chat-history-db'
import {
  describeSceneImageError,
  finalizeProductionAfterImages,
  generateSceneImageAsset,
  guideToScriptPart,
  runChatProductionPipeline,
} from '../../ai-chat/services/chat-production'
import type { SceneSummary } from '../../ai-chat/events'
import { AudioGenerationPanel } from './AudioGenerationPanel'
import { ChatHistoryDrawer } from './ChatHistoryDrawer'
import { VideoGenerationPanel } from './VideoGenerationPanel'
import { parseGuideToVideoScenes, type VideoScenePlan } from '../services/video-generation'
import {
  IconNleAspectRatio,
  IconNleAssistant,
  IconNleAudioMix,
  IconNleCaptions,
  IconNleMontage,
} from './StudioIcons'
import { useEditorStore } from '../editor-store'
import { usePlayheadStore } from '../playback/playhead-store'
import { AI_PREFS_EVENT } from '../services/ai-preferences'
import {
  isQuotaOrModelUnavailableError,
  readProviderRegistry,
  resolveFallbackCandidates,
  supportsTextChatKind,
  type ProviderRegistry,
} from '../services/ai-provider-registry'
import { cancelAIChat, type AnalysisDepth } from '../services/ai-chat'
import {
  createEmptyThread,
  deriveThreadTitle,
  readChatThreads,
  writeChatThreads,
  type ChatEntry,
  type ChatThread,
} from '../services/ai-chat-threads'
import { applyAIOperations, extractAIProposal, extractAIVideoGuide, parseToolCallProposal } from '../services/ai-operations'
import { toast } from '../../../shared/ui/toast-service'
import { t } from '../../../shared/i18n/locale'
import { TranscriptReview } from './TranscriptReview'
import { transcribeTimelineLocally } from '../services/subtitle-generator'
import type { SilenceSuggestion } from '../model'

export type AssistantMode = 'create' | 'edit' | 'video' | 'audio'
type Props = {
  open: boolean
  onClose: () => void
  projectName: string
  projectId?: string
  activeMode?: AssistantMode
  onModeChange?: (mode: AssistantMode) => void
  onOpenExport?: () => void
  onOpenPreferences?: () => void
}
type Mode = AssistantMode
const HISTORY_LIMIT = CHAT_MEMORY_WINDOW
const modelKey = (projectId?: string, projectName?: string) => {
  if (projectId) return `sparta-ai-chat-model:id:${projectId}`
  return `sparta-ai-chat-model:${encodeURIComponent(projectName || 'default')}`
}
const HANDLED_TOOL_NAMES: ReadonlySet<string> = new Set(['propose_timeline_edits'])

function getAssignedModel(registry: ProviderRegistry, key: string) {
  const [profileId, ...modelParts] = key.split('::')
  const id = modelParts.join('::')
  const profile = registry.profiles.find((item) => item.id === profileId && supportsTextChatKind(item.kind))
  const model = profile?.models.find((item) => item.id === id && item.capabilities.includes('text'))
  return profile && model ? { profile, model } : null
}

export const AssistantPanel = memo(function AssistantPanel(props: Props) {
  return <AssistantPanelSession key={props.projectId ?? props.projectName} {...props} />
})

function AssistantPanelSession({ open, onClose, projectName, projectId, activeMode, onModeChange, onOpenExport, onOpenPreferences }: Props) {
  const [internalMode, setInternalMode] = useState<Mode>('edit')
  const mode = activeMode ?? internalMode
  const setMode = (next: Mode) => {
    setInternalMode(next)
    onModeChange?.(next)
  }
  const [draft, setDraft] = useState('')
  const [registry, setRegistry] = useState<ProviderRegistry>(readProviderRegistry)
  const options = useMemo(
    () =>
      registry.profiles
        .filter((profile) => supportsTextChatKind(profile.kind))
        .flatMap((profile) =>
          profile.models
            .filter((model) => model.capabilities.includes('text'))
            .map((model) => ({ key: `${profile.id}::${model.id}`, profile, model })),
        ),
    [registry],
  )
  const assignedKey = registry.assignments.text ?? ''
  const [selectedKey, setSelectedKey] = useState(() => {
    try { return window.localStorage.getItem(modelKey(projectId, projectName)) || '' } catch { return '' }
  })
  const selected =
    getAssignedModel(registry, selectedKey) ??
    getAssignedModel(registry, assignedKey) ??
    (options[0] ? { profile: options[0].profile, model: options[0].model } : null)
  const selectedKeyValue = selected ? `${selected.profile.id}::${selected.model.id}` : ''
  const [depth, setDepth] = useState<AnalysisDepth>(() => {
    try { const saved = window.localStorage.getItem('sparta-ai-analysis-depth'); return saved === 'concise' || saved === 'deep' ? saved : 'balanced' } catch { return 'balanced' }
  })
  const [threads, setThreads] = useState<ChatThread[]>(() => readChatThreads(projectId, projectName))
  const [activeThreadId, setActiveThreadId] = useState<string>(() => readChatThreads(projectId, projectName)[0]?.id ?? '')
  const [historyOpen, setHistoryOpen] = useState(false)
  const activeThread = useMemo(
    () => threads.find((item) => item.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId],
  )
  const messages = useMemo(() => activeThread?.messages ?? [], [activeThread])
  const [requesting, setRequesting] = useState(false)
  const [error, setError] = useState('')
  const feedRef = useRef<HTMLDivElement>(null)
  const followLatestRef = useRef(true)
  const initialHistoryAnchorRef = useRef(true)
  const [showLatestButton, setShowLatestButton] = useState(false)
  const sequence = useEditorStore((state) => state.sequence)
  const transcript = useEditorStore((state) => state.transcript)
  const setTranscript = useEditorStore((state) => state.setTranscript)
  const splitClipRange = useEditorStore((state) => state.splitClipRange)
  const setPlayhead = useEditorStore((state) => state.setPlayhead)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [transcriptBusy, setTranscriptBusy] = useState(false)
  const [transcriptStatus, setTranscriptStatus] = useState('')
  const [pendingVideoScenes, setPendingVideoScenes] = useState<VideoScenePlan[] | null>(null)
  const [videoStudioKey, setVideoStudioKey] = useState(0)
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null)
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editingDraft, setEditingDraft] = useState('')
  const [retryingMessageId, setRetryingMessageId] = useState<string | null>(null)
  const [subagentWindowOpen, setSubagentWindowOpen] = useState(false)
  const [subagentInspectParts, setSubagentInspectParts] = useState<MessagePart[]>([])
  const [quickFormat, setQuickFormat] = useState<'9:16' | '16:9' | '1:1'>('9:16')
  const [quickDuration, setQuickDuration] = useState<'15s' | '30s' | '60s'>('30s')
  const [hasOlderMessages, setHasOlderMessages] = useState(false)
  const [oldestSeq, setOldestSeq] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [contextMenuOpen, setContextMenuOpen] = useState(false)
  const [slashDismissed, setSlashDismissed] = useState(false)
  const composerRef = useRef<HTMLFormElement>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)
  const contextTriggerRef = useRef<HTMLButtonElement>(null)
  const activeRun = useAIChatStore(selectActiveRun)
  const activeExport = useAIChatStore((state) => state.activeExport)
  const cancelActiveExport = useAIChatStore((state) => state.cancelActiveExport)
  const streamingMessage = useAIChatStore((state) =>
    state.activeRun ? state.messagesById[state.activeRun.messageId] : undefined,
  )
  useEffect(() => {
    const key = projectId ?? projectName
    useAIChatStore.getState().resetForProject(key)
    return () => {
      useAIChatStore.getState().resetForProject('')
    }
  }, [projectId, projectName])
  const activeRequestIdRef = useRef<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const textStreamBuf = useStreamBuffer((chunk) => {
    const runId = activeRequestIdRef.current
    if (runId) useAIChatStore.getState().dispatchAgentEvent({ type: 'text_delta', run_id: runId, text: chunk })
  })
  const reasoningStreamBuf = useStreamBuffer((chunk) => {
    const runId = activeRequestIdRef.current
    if (runId) useAIChatStore.getState().dispatchAgentEvent({ type: 'reasoning_delta', run_id: runId, text: chunk })
  })
  const silenceSuggestions = useEditorStore((state) => state.silenceSuggestions)
  const setSilenceSuggestions = useEditorStore((state) => state.setSilenceSuggestions)

  const runLocalTranscription = async () => {
    setTranscriptBusy(true)
    try {
      const result = await transcribeTimelineLocally({ onProgress: setTranscriptStatus })
      setTranscript(result.cues)
      setSilenceSuggestions(result.pauses)
      if (result.cues.length) toast.success(t('Transcripción lista', 'Transcript ready'), { description: `${result.cues.length} ${t('segmentos', 'segments')} · ${result.pauses.length} ${t('pausas sugeridas', 'suggested pauses')}` })
      else toast.warning(t('No se detectó voz para transcribir', 'No speech was detected to transcribe'))
    } catch (reason) {
      toast.error(t('No se pudo analizar el video', 'Could not analyze the video'), { description: reason instanceof Error ? reason.message : String(reason) })
    } finally { setTranscriptBusy(false); setTranscriptStatus('') }
  }

  const applySilenceCut = (suggestion: SilenceSuggestion) => {
    const removed = splitClipRange(suggestion.clipId, suggestion.start, suggestion.end)
    if (removed > 0) {
      toast.success(t('Pausa eliminada', 'Pause removed'), { description: `${removed.toFixed(2)} s · ${t('Puedes deshacer con Ctrl+Z', 'Undo with Ctrl+Z')}` })
    }
  }

  useEffect(() => {
    const refresh = () => setRegistry(readProviderRegistry())
    window.addEventListener(AI_PREFS_EVENT, refresh)
    return () => window.removeEventListener(AI_PREFS_EVENT, refresh)
  }, [])
  useEffect(() => {
    const feed = feedRef.current
    if (!feed) return
    if (initialHistoryAnchorRef.current) {
      initialHistoryAnchorRef.current = false
      const latestTurn = [...messages].reverse().find((message) => message.role === 'assistant') ?? messages.at(-1)
      if (latestTurn) {
        followLatestRef.current = false
        requestAnimationFrame(() => {
          const currentFeed = feedRef.current
          const target = currentFeed?.querySelector<HTMLElement>(`[data-message-id="${latestTurn.id}"]`)
          if (!currentFeed || !target) return
          const top = target.getBoundingClientRect().top - currentFeed.getBoundingClientRect().top + currentFeed.scrollTop - 8
          currentFeed.scrollTop = Math.max(0, top)
          setShowLatestButton(currentFeed.scrollHeight - currentFeed.scrollTop - currentFeed.clientHeight >= 56)
        })
        return
      }
    }
    if (!followLatestRef.current) return
    if (typeof feed.scrollTo === 'function') feed.scrollTo({ top: feed.scrollHeight, behavior: requesting ? 'auto' : 'smooth' }); else feed.scrollTop = feed.scrollHeight;
  }, [messages, requesting, mode])

  const updateScrollFollow = () => {
    const feed = feedRef.current
    if (!feed) return
    const atLatest = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 56
    followLatestRef.current = atLatest
    setShowLatestButton(!atLatest)
  }

  const jumpToLatest = () => {
    followLatestRef.current = true
    setShowLatestButton(false)
    if (feedRef.current) { if (typeof feedRef.current.scrollTo === 'function') feedRef.current.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' }); else feedRef.current.scrollTop = feedRef.current.scrollHeight; }
  }

  const scrollToMessageStart = (id: string) => {
    requestAnimationFrame(() => {
      const feed = feedRef.current
      const message = feed?.querySelector<HTMLElement>(`[data-message-id="${id}"]`)
      if (!feed || !message) return
      const top = message.getBoundingClientRect().top - feed.getBoundingClientRect().top + feed.scrollTop - 8
      if (typeof feed.scrollTo === 'function') feed.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); else feed.scrollTop = Math.max(0, top);
    })
  }

  const buildProjectContext = () => {
    const state = useEditorStore.getState()
    const currentPlayhead = usePlayheadStore.getState().time
    const { tracks, assets, markers, selectedClipId, sequence: seq, transcript: cues, silenceSuggestions: pauses } = state
    const allClips = tracks.flatMap((track) => track.clips)
    const selectedClip = allClips.find((clip) => clip.id === selectedClipId)
    const duration = Math.max(0, ...allClips.map((clip) => clip.start + clip.duration))
    const ratio = seq.width / Math.max(1, seq.height)
    const orientation = Math.abs(ratio - 9 / 16) < 0.08
      ? '9:16 vertical (Reels/TikTok/Shorts)'
      : Math.abs(ratio - 16 / 9) < 0.08
        ? '16:9 horizontal (YouTube/Desktop)'
        : Math.abs(ratio - 1) < 0.08
          ? '1:1 cuadrado'
          : `${seq.width}:${seq.height}`
    const textClips = allClips.filter((clip) => Boolean(clip.text))
    const videoClips = allClips.filter((clip) => clip.kind === 'video' && !clip.text)
    const audioClips = allClips.filter((clip) => clip.kind === 'audio')
    const gaps: string[] = []
    for (const track of tracks) {
      const sorted = [...track.clips].sort((a, b) => a.start - b.start)
      for (let i = 1; i < sorted.length; i += 1) {
        const prevEnd = sorted[i - 1].start + sorted[i - 1].duration
        const gap = sorted[i].start - prevEnd
        if (gap > 0.5) gaps.push(`${track.name} (${prevEnd.toFixed(1)}s–${sorted[i].start.toFixed(1)}s, ${gap.toFixed(1)}s)`)
      }
    }
    const trackSummary = tracks.map((track) => {
      const clipsDesc = track.clips
        .map((clip) => {
          const extras: string[] = [`vol=${clip.volume ?? 100}%`, `op=${clip.opacity ?? 100}%`]
          if (clip.fadeIn || clip.fadeOut) extras.push(`fade=${(clip.fadeIn ?? 0).toFixed(1)}/${(clip.fadeOut ?? 0).toFixed(1)}s`)
          if (clip.text) extras.push(`texto="${clip.text.slice(0, 36)}"`)
          return `${clip.title} [id=${clip.id}, tipo=${clip.text ? 'text' : clip.kind}] ${clip.start.toFixed(2)}s–${(clip.start + clip.duration).toFixed(2)}s (${extras.join(', ')})`
        })
        .join('; ')
      return `${track.name} [id=${track.id}] (${track.kind}): ${clipsDesc || 'vacía'}`
    }).join('\n')
    const mediaSummary = assets.map((asset) => `${asset.title} (${asset.type}${asset.detail ? `, ${asset.detail}` : ''})`).join(', ')
    const markerSummary = markers.length
      ? markers.map((marker) => `${marker.time.toFixed(2)}s: ${marker.label}`).join('; ')
      : 'ninguno'
    const transcriptSummary = cues.length
      ? cues.slice(0, 12).map((cue) => `[${cue.start.toFixed(1)}s–${(cue.start + cue.duration).toFixed(1)}s] ${cue.text}`).join(' | ')
      : 'sin transcripción local'
    const silenceSummary = pauses.length
      ? `${pauses.length} pausas detectadas (${pauses.reduce((acc, item) => acc + Math.max(0, item.end - item.start), 0).toFixed(1)} s removibles)`
      : 'sin pausas analizadas'
    const diagnostics = [
      allClips.length === 0 ? 'Línea de tiempo vacía (proyecto nuevo)' : `${videoClips.length} clips visuales, ${audioClips.length} de audio, ${textClips.length} de texto/subtítulos`,
      textClips.length === 0 && duration > 0 ? 'Sin subtítulos ni titulares todavía' : null,
      gaps.length > 0 ? `Huecos detectados: ${gaps.slice(0, 4).join(', ')}` : null,
    ].filter(Boolean).join(' · ')
    return [
      `Proyecto: ${projectName}`,
      `Secuencia: ${seq.width}×${seq.height} (${orientation}), ${seq.frameRate} fps, duración actual ${duration.toFixed(2)} s.`,
      `Diagnóstico rápido: ${diagnostics}.`,
      `Cabezal: ${currentPlayhead.toFixed(2)} s. Clip seleccionado: ${selectedClip ? `${selectedClip.title} [id=${selectedClip.id}] en ${selectedClip.start.toFixed(2)} s, duración ${selectedClip.duration.toFixed(2)} s` : 'ninguno'}.`,
      `Pistas y clips:\n${trackSummary || 'Sin pistas.'}`,
      `Medios catalogados: ${mediaSummary || 'ninguno'}.`,
      `Marcadores (${markers.length}): ${markerSummary}.`,
      `Transcripción (${cues.length} segmentos): ${transcriptSummary}. Silencios: ${silenceSummary}.`,
      'Presets de texto disponibles en Sparta Video: hormozi-karaoke, capcut-pop-pill, cine-sub-minimal, editorial-hook, kinetic-neon-glow, lower-third-studio, typewriter-docu, bounce-viral.',
      'Este resumen no incluye rutas locales ni archivos fuente.',
    ].join('\n')
  }

  const commitThreads = (nextThreads: ChatThread[]) => {
    setThreads(nextThreads)
    if (!writeChatThreads(nextThreads, projectId, projectName)) {
      setError(t('No se pudo guardar el historial en este equipo.', 'Could not save chat history on this device.'))
    }
  }

  const persist = (next: ChatEntry[]) => {
    const bounded = next.slice(-HISTORY_LIMIT)
    const now = new Date().toISOString()
    const targetId = activeThread?.id ?? createEmptyThread().id
    const updated = threads.some((item) => item.id === targetId)
      ? threads.map((item) =>
          item.id === targetId
            ? {
                ...item,
                title: item.messages.length === 0 ? deriveThreadTitle(bounded, t('Nuevo chat', 'New chat')) : item.title,
                updatedAt: now,
                messages: bounded,
              }
            : item,
        )
      : [{ id: targetId, title: deriveThreadTitle(bounded, t('Nuevo chat', 'New chat')), createdAt: now, updatedAt: now, messages: bounded }, ...threads]
    commitThreads(updated)
    void saveThreadMessagesToDb(projectId ?? projectName, targetId, bounded)
  }

  const savedThreads = useMemo(
    () => threads.filter((item) => item.messages.length > 0),
    [threads],
  )
  const canStartNewThread = !requesting && messages.length > 0

  const startNewThread = () => {
    if (requesting) return
    if (messages.length === 0) {
      setError('')
      setMode('edit')
      setHistoryOpen(false)
      return
    }
    const existingEmpty = threads.find((item) => item.messages.length === 0)
    if (existingEmpty) {
      setActiveThreadId(existingEmpty.id)
      setError('')
      setMode('edit')
      return
    }
    const fresh = createEmptyThread(t('Nuevo chat', 'New chat'))
    const nextThreads = [fresh, ...savedThreads]
    setActiveThreadId(fresh.id)
    setError('')
    setMode('edit')
    setThreads(nextThreads)
  }

  const selectThread = (threadId: string) => {
    setActiveThreadId(threadId)
    setMode('edit')
    setError('')
    setThreads((prev) => prev.filter((item) => item.id === threadId || item.messages.length > 0))
  }

  const deleteThread = (threadId: string) => {
    if (requesting) return
    void deleteThreadFromDb(threadId)
    const remaining = threads.filter((item) => item.id !== threadId)
    const remainingSaved = remaining.filter((item) => item.messages.length > 0)
    setError('')
    if (remainingSaved.length === 0) {
      const fresh = createEmptyThread(t('Nuevo chat', 'New chat'))
      setActiveThreadId(fresh.id)
      commitThreads([fresh])
      setHistoryOpen(false)
    } else {
      if (activeThread?.id === threadId) {
        setActiveThreadId(remainingSaved[0].id)
      }
      commitThreads(remainingSaved)
    }
    toast.info(t('Conversación eliminada', 'Conversation deleted'))
  }

  const stopCurrentRequest = () => {
    const reqId = activeRequestIdRef.current
    if (reqId) {
      void cancelAIChat(reqId)
      activeRequestIdRef.current = null
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
  }

  useEffect(() => {
    const threadId = activeThread?.id
    if (!threadId) return
    let cancelled = false
    void loadThreadMessagesPage(threadId, { limit: CHAT_MEMORY_WINDOW }).then((page) => {
      if (cancelled) return
      setHasOlderMessages(page.hasMore)
      setOldestSeq(page.oldestSeq)
    })
    return () => {
      cancelled = true
    }
  }, [activeThread?.id])

  const loadOlderMessages = async () => {
    const threadId = activeThread?.id
    if (!threadId || loadingOlder || !hasOlderMessages) return
    setLoadingOlder(true)
    try {
      const page = await loadThreadMessagesPage(threadId, {
        beforeSeq: oldestSeq,
        limit: CHAT_MEMORY_WINDOW,
      })
      if (page.messages.length > 0) {
        setThreads((prev) =>
          prev.map((item) => {
            if (item.id !== threadId) return item
            const existingIds = new Set(item.messages.map((m) => m.id))
            const freshOlder = page.messages.filter((m) => !existingIds.has(m.id))
            if (freshOlder.length === 0) return item
            return { ...item, messages: [...freshOlder, ...item.messages] }
          }),
        )
      }
      setHasOlderMessages(page.hasMore)
      setOldestSeq(page.oldestSeq)
    } finally {
      setLoadingOlder(false)
    }
  }

  const runChatRequest = async (history: ChatEntry[]) => {
    if (!selected) return
    const controller = new AbortController()
    abortControllerRef.current = controller
    const store = useAIChatStore.getState()
    const attempts = [
      { key: selectedKeyValue, profile: selected.profile, model: selected.model },
      ...resolveFallbackCandidates(registry, 'text', selectedKeyValue, 2),
    ]
    setRequesting(true)
    setError('')

    let lastError: unknown = null
    try {
      for (let attemptIdx = 0; attemptIdx < attempts.length; attemptIdx += 1) {
        if (controller.signal.aborted) break
        const candidate = attempts[attemptIdx]
        const hasMoreFallbacks = attemptIdx < attempts.length - 1
        const runId = `run-${crypto.randomUUID()}`
        const assistantMsgId = crypto.randomUUID()
        activeRequestIdRef.current = runId
        textStreamBuf.reset()
        reasoningStreamBuf.reset()
        store.startRun(runId, assistantMsgId)

        try {
          const answer = await startAgentRun({
            runId,
            profile: candidate.profile,
            modelId: candidate.model.id,
            messages: history.map(({ role, content }) => ({ role, content })),
            projectContext: buildProjectContext(),
            mode: mode === 'create' ? 'create' : 'edit',
            depth,
            signal: controller.signal,
            onEvent: (event) => {
              if (event.type === 'run_failed' && hasMoreFallbacks && isQuotaOrModelUnavailableError(event.error)) {
                // Suppress transient quota error card; we will retry silently with fallback model
                return
              }
              if (event.type === 'text_delta') {
                reasoningStreamBuf.flushNow()
                textStreamBuf.push(event.text)
                return
              }
              if (event.type === 'reasoning_delta') {
                textStreamBuf.flushNow()
                reasoningStreamBuf.push(event.text)
                return
              }
              reasoningStreamBuf.flushNow()
              textStreamBuf.flushNow()
              useAIChatStore.getState().dispatchAgentEvent(
                event.type === 'phase' && event.phase === 'waitingProvider'
                  ? { ...event, detail: candidate.model.name }
                  : event,
              )
            },
          })
          reasoningStreamBuf.flushNow()
          textStreamBuf.flushNow()

          if (attemptIdx > 0) {
            selectModel(candidate.key)
            toast.info(t(`Respondido con respaldo: ${candidate.model.name}`, `Answered with fallback: ${candidate.model.name}`))
          }

          const finishedModel = useAIChatStore.getState().messagesById[assistantMsgId]
          const elapsedSeconds = finishedModel?.elapsedSeconds
          const baseAssistant: ChatEntry = finishedModel
            ? {
                ...messageToChatEntry({ ...finishedModel, streaming: false }),
                content: messageToChatEntry(finishedModel).content || answer,
              }
            : {
                id: assistantMsgId,
                role: 'assistant',
                content: answer,
                parts: [{ id: `${assistantMsgId}:text`, type: 'text', text: answer }],
                ...(elapsedSeconds !== undefined ? { elapsedSeconds } : {}),
              }
          const detectedProposal =
            parseToolCallProposal(baseAssistant.toolCalls) ?? extractAIProposal(baseAssistant.content)
          const detectedGuide = detectedProposal?.guide ?? extractAIVideoGuide(baseAssistant.content)
          const existingParts = baseAssistant.parts ?? []
          const assistantMessage: ChatEntry =
            detectedGuide &&
            (detectedGuide.scenes?.length ?? 0) > 0 &&
            !existingParts.some((p) => p.type === 'script')
              ? {
                  ...baseAssistant,
                  parts: [...existingParts, guideToScriptPart(detectedGuide)],
                }
              : baseAssistant
          persist([...history, assistantMessage])
          lastError = null
          break
        } catch (reason) {
          reasoningStreamBuf.flushNow()
          textStreamBuf.flushNow()
          useAIChatStore.getState().finishActiveRun()
          const isCancelled = controller.signal.aborted || (reason instanceof Error && /cancel|abort/i.test(reason.message))
          if (isCancelled) {
            lastError = null
            break
          }
          lastError = reason
          if (hasMoreFallbacks && isQuotaOrModelUnavailableError(reason)) {
            const nextCandidate = attempts[attemptIdx + 1]
            toast.info(
              t(
                `Cuota limitada en ${candidate.model.name} · Cambiando a ${nextCandidate.model.name}…`,
                `Quota limit on ${candidate.model.name} · Switching to ${nextCandidate.model.name}…`,
              ),
            )
            continue
          }
          break
        }
      }

      if (lastError) {
        const rawMsg = lastError instanceof Error ? lastError.message : String(lastError)
        const cleanMsg = isQuotaOrModelUnavailableError(lastError)
          ? t(
              'Se alcanzó el límite de cuota en los modelos probados. Selecciona otro modelo en el selector o revisa tu cuota en el proveedor.',
              'Quota limit reached across the tried models. Pick another model in the selector or check your provider quota.',
            )
          : rawMsg
        setError(cleanMsg)
      }
    } finally {
      activeRequestIdRef.current = null
      abortControllerRef.current = null
      useAIChatStore.getState().finishActiveRun()
      setRequesting(false)
    }
  }

  const send = async () => {
    const clean = draft.trim()
    if (!clean || requesting || !selected) return
    setDraft(''); setError('')
    const userMessage: ChatEntry = { id: crypto.randomUUID(), role: 'user', content: clean }
    const next = [...messages, userMessage].slice(-HISTORY_LIMIT)
    followLatestRef.current = false
    setShowLatestButton(false)
    persist(next)
    scrollToMessageStart(userMessage.id)
    await runChatRequest(next)
  }

  const copyMessage = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedMessageId(id)
      window.setTimeout(() => setCopiedMessageId((curr) => (curr === id ? null : curr)), 1600)
    })
  }

  const resendFromUserMessage = async (messageIndex: number, overrideContent?: string) => {
    if (requesting || !selected) return
    const target = messages[messageIndex]
    if (!target || target.role !== 'user') return
    const finalText = (overrideContent ?? target.content).trim()
    if (!finalText) return
    const updatedUser: ChatEntry = { ...target, content: finalText }
    const trimmedHistory = [...messages.slice(0, messageIndex), updatedUser]
    setEditingMessageId(null)
    setEditingDraft('')
    setError('')
    followLatestRef.current = false
    setShowLatestButton(false)
    persist(trimmedHistory)
    scrollToMessageStart(updatedUser.id)
    await runChatRequest(trimmedHistory)
  }

  const regenerateLast = async () => {
    const lastUserIndex = [...messages].map((m) => m.role).lastIndexOf('user')
    if (lastUserIndex < 0) return
    await resendFromUserMessage(lastUserIndex)
  }

  const runProductionInChat = async (
    scenes: SceneSummary[],
    objective?: string,
    sourceMessageId?: string,
    prodOptions?: ProductionOptions,
  ) => {
    if (requesting || scenes.length === 0) return
    const baseMessages = sourceMessageId
      ? messages.map((entry) => {
          if (entry.id !== sourceMessageId) return entry
          const existingParts = entry.parts ?? chatEntryToMessage(entry).parts
          const hasScript = existingParts.some((p) => p.type === 'script')
          const nextParts = hasScript
            ? existingParts.map((p) => (p.type === 'script' ? { ...p, approved: true, scenes } : p))
            : [
                ...existingParts,
                {
                  id: `script-${entry.id}`,
                  type: 'script' as const,
                  scriptId: `script-${entry.id}`,
                  scenes,
                  approved: true,
                },
              ]
          return { ...entry, parts: nextParts }
        })
      : messages
    if (sourceMessageId) {
      persist(baseMessages)
    }
    const runId = `prod-${crypto.randomUUID()}`
    const assistantMsgId = crypto.randomUUID()
    const controller = new AbortController()
    activeRequestIdRef.current = runId
    abortControllerRef.current = controller
    const store = useAIChatStore.getState()
    store.startRun(runId, assistantMsgId, { skipInitialReasoning: true })
    setSubagentInspectParts([])
    setSubagentWindowOpen(true)
    setRequesting(true)
    try {
      const result = await runChatProductionPipeline({
        runId,
        scenes,
        objective,
        options: prodOptions,
        scriptModel: baseMessages.find((entry) => entry.id === sourceMessageId)?.parts
          ?.find((part) => part.type === 'reasoning')?.phases
          .find((step) => step.phase === 'waitingProvider')?.detail,
        signal: controller.signal,
        onEvent: (event) => useAIChatStore.getState().dispatchAgentEvent(event),
      })
      const finishedModel = useAIChatStore.getState().messagesById[assistantMsgId]
      if (finishedModel) {
        const settledParts = finishedModel.parts.map((part) => {
          if (part.type !== 'image_batch') return part
          return {
            ...part,
            items: part.items.map((item) =>
              item.status === 'pending'
                ? { ...item, status: 'error' as const, error: item.error || t('No se pudo generar', 'Generation failed') }
                : item,
            ),
          }
        })
        const entry = messageToChatEntry({ ...finishedModel, parts: settledParts, streaming: false })
        setSubagentInspectParts(settledParts)
        persist([...baseMessages, entry])
      }
      if (!controller.signal.aborted) {
        if (result.awaitingImageApproval) {
          toast.success(
            t(`${result.imagesCreated} escena(s) generadas`, `${result.imagesCreated} scene(s) generated`),
            {
              description: t(
                'Revísalas y pulsa "Aprobar y montar" o "Animar a Video IA".',
                'Review them and click "Approve & mount" or "Animate to AI Video".',
              ),
            },
          )
        } else if (result.imagesCreated === 0 && result.audioCreated && finishedModel?.parts.some((part) => part.type === 'image_batch')) {
          toast.warning(
            t('Locución lista · 0 imágenes generadas', 'Narration ready · 0 images generated'),
            { description: t('Consulta el motivo en Imágenes de escenas.', 'See Scene images for the cause.') },
          )
        } else if (finishedModel?.parts.some((part) => part.type === 'production' && part.stages.some((stage) => stage.status === 'partial' || stage.status === 'error'))) {
          toast.warning(t('La producción terminó con errores', 'Production finished with errors'))
        } else {
          toast.success(
            t('Producción completada en el chat', 'Production completed in chat'),
            { description: `${result.imagesCreated} img · ${result.audioCreated ? 'voz IA' : 'sin voz'} · +${result.clipsAdded} clips` },
          )
        }
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    } finally {
      activeRequestIdRef.current = null
      abortControllerRef.current = null
      useAIChatStore.getState().finishActiveRun()
      setRequesting(false)
    }
  }

  const findSceneById = (messageId: string, sceneId: string): SceneSummary => {
    const targetEntry = messages.find((m) => m.id === messageId)
    const ownScript = targetEntry?.parts?.find((p) => p.type === 'script')
    const ownScene = ownScript?.type === 'script' ? ownScript.scenes.find((s) => s.scene_id === sceneId) : undefined
    if (ownScene) return ownScene
    const recentScene = [...messages]
      .reverse()
      .flatMap((m) => m.parts ?? [])
      .find((p): p is Extract<MessagePart, { type: 'script' }> => p.type === 'script')
      ?.scenes.find((s) => s.scene_id === sceneId)
    if (recentScene) return recentScene
    const batchPart = targetEntry?.parts?.find((p) => p.type === 'image_batch')
    const imgItem = batchPart?.type === 'image_batch' ? batchPart.items.find((i) => i.sceneId === sceneId) : undefined
    return {
      scene_id: sceneId,
      index: 0,
      title: imgItem?.label || sceneId,
      duration_ms: 3500,
      visual_prompt: imgItem?.label || sceneId,
      narration: '',
    }
  }

  const regenerateSceneInChat = async (messageId: string, sceneId: string) => {
    if (requesting || retryingMessageId) return
    const targetScene = findSceneById(messageId, sceneId)
    const toastId = toast.loading(t(`Regenerando ${targetScene.title}…`, `Regenerating ${targetScene.title}…`))
    setRetryingMessageId(messageId)
    const pendingMessages = messages.map((entry) => {
      if (entry.id !== messageId || !entry.parts) return entry
      return {
        ...entry,
        parts: entry.parts.map((part) =>
          part.type === 'image_batch'
            ? {
                ...part,
                items: part.items.map((existing) =>
                  existing.sceneId === sceneId ? { ...existing, status: 'pending' as const, error: undefined } : existing,
                ),
              }
            : part,
        ),
      }
    })
    persist(pendingMessages)
    try {
      const { item, mediaItem } = await generateSceneImageAsset({ scene: targetScene })
      useEditorStore.getState().addAssets([mediaItem])
      const updatedMessages = pendingMessages.map((entry) => {
        if (entry.id !== messageId || !entry.parts) return entry
        return {
          ...entry,
          parts: entry.parts.map((part) => {
            if (part.type !== 'image_batch') return part
            return {
              ...part,
              items: part.items.map((existing) => (existing.sceneId === sceneId ? item : existing)),
            }
          }),
        }
      })
      persist(updatedMessages)
      toast.success(t('Escena regenerada', 'Scene regenerated'), { id: toastId })
    } catch (reason) {
      const { short, full } = describeSceneImageError(reason)
      const updatedMessages = pendingMessages.map((entry) => {
        if (entry.id !== messageId || !entry.parts) return entry
        return {
          ...entry,
          parts: entry.parts.map((part) => {
            if (part.type !== 'image_batch') return part
            return {
              ...part,
              items: part.items.map((existing) =>
                existing.sceneId === sceneId ? { ...existing, status: 'error' as const, error: short } : existing,
              ),
            }
          }),
        }
      })
      persist(updatedMessages)
      toast.error(short, {
        id: toastId,
        description: full !== short ? full.slice(0, 140) : undefined,
      })
    } finally {
      setRetryingMessageId(null)
    }
  }

  const regenerateFailedScenesInChat = async (messageId: string, sceneIds: string[]) => {
    if (requesting || retryingMessageId || sceneIds.length === 0) return
    const toastId = toast.loading(
      t(`Reintentando ${sceneIds.length} escena(s)…`, `Retrying ${sceneIds.length} scene(s)…`),
    )
    setRetryingMessageId(messageId)
    const idSet = new Set(sceneIds)
    let workingMessages = messages.map((entry) => {
      if (entry.id !== messageId || !entry.parts) return entry
      return {
        ...entry,
        parts: entry.parts.map((part) =>
          part.type === 'image_batch'
            ? {
                ...part,
                items: part.items.map((existing) =>
                  idSet.has(existing.sceneId) ? { ...existing, status: 'pending' as const, error: undefined } : existing,
                ),
              }
            : part,
        ),
      }
    })
    persist(workingMessages)
    let succeeded = 0
    let lastErr: ReturnType<typeof describeSceneImageError> | null = null

    try {
      for (let i = 0; i < sceneIds.length; i += 1) {
        const sceneId = sceneIds[i]
        if (lastErr?.blocksBatch) {
          workingMessages = workingMessages.map((entry) => {
            if (entry.id !== messageId || !entry.parts) return entry
            return {
              ...entry,
              parts: entry.parts.map((part) =>
                part.type === 'image_batch'
                  ? {
                      ...part,
                      items: part.items.map((existing) =>
                        existing.sceneId === sceneId
                          ? { ...existing, status: 'skipped' as const, error: t('Pendiente de reintento tras el fallo anterior', 'Awaiting retry after the previous failure') }
                          : existing,
                      ),
                    }
                  : part,
              ),
            }
          })
          continue
        }
        const targetScene = findSceneById(messageId, sceneId)
        try {
          const { item, mediaItem } = await generateSceneImageAsset({ scene: targetScene })
          useEditorStore.getState().addAssets([mediaItem])
          succeeded += 1
          workingMessages = workingMessages.map((entry) => {
            if (entry.id !== messageId || !entry.parts) return entry
            return {
              ...entry,
              parts: entry.parts.map((part) =>
                part.type === 'image_batch'
                  ? {
                      ...part,
                      items: part.items.map((existing) => (existing.sceneId === sceneId ? item : existing)),
                    }
                  : part,
              ),
            }
          })
          persist(workingMessages)
        } catch (reason) {
          lastErr = describeSceneImageError(reason)
          workingMessages = workingMessages.map((entry) => {
            if (entry.id !== messageId || !entry.parts) return entry
            return {
              ...entry,
              parts: entry.parts.map((part) =>
                part.type === 'image_batch'
                  ? {
                      ...part,
                      items: part.items.map((existing) =>
                        existing.sceneId === sceneId
                          ? { ...existing, status: 'error' as const, error: lastErr!.short }
                          : existing,
                      ),
                    }
                  : part,
              ),
            }
          })
        }
      }

      persist(workingMessages)
      if (succeeded === sceneIds.length) {
        toast.success(t(`${succeeded} escena(s) regeneradas`, `${succeeded} scene(s) regenerated`), { id: toastId })
      } else if (succeeded > 0) {
        toast.warning(t(`${succeeded}/${sceneIds.length} escenas generadas`, `${succeeded}/${sceneIds.length} scenes generated`), {
          id: toastId,
          description: lastErr?.short,
        })
      } else {
        toast.error(lastErr?.short ?? t('No se pudieron regenerar las escenas', 'Could not regenerate scenes'), {
          id: toastId,
          description: lastErr && lastErr.full !== lastErr.short ? lastErr.full.slice(0, 140) : undefined,
        })
      }
    } finally {
      setRetryingMessageId(null)
    }
  }

  const animateSceneInVideoStudio = (messageId: string, sceneId: string) => {
    const targetEntry = messages.find((m) => m.id === messageId)
    const scriptPart = targetEntry?.parts?.find((p) => p.type === 'script')
    const sceneFromScript =
      scriptPart?.type === 'script'
        ? scriptPart.scenes.find((s) => s.scene_id === sceneId)
        : undefined
    const batchPart = targetEntry?.parts?.find((p) => p.type === 'image_batch')
    const imgItem =
      batchPart?.type === 'image_batch'
        ? batchPart.items.find((i) => i.sceneId === sceneId)
        : undefined
    // Also look back for the most recent script part if this is a production message
    const recentScript =
      sceneFromScript ??
      [...messages]
        .reverse()
        .flatMap((m) => m.parts ?? [])
        .find((p): p is Extract<MessagePart, { type: 'script' }> => p.type === 'script')
        ?.scenes.find((s) => s.scene_id === sceneId)
    const plan: VideoScenePlan = {
      id: sceneId,
      title: recentScript?.title || imgItem?.label || sceneId,
      durationSeconds: recentScript ? Math.max(2, Math.round(recentScript.duration_ms / 1000)) : 5,
      prompt: recentScript?.visual_prompt || imgItem?.label || sceneId,
      cameraMotion: 'dolly-in',
      audioOrText: recentScript?.narration || '',
      status: 'idle',
    }
    setPendingVideoScenes([plan])
    setVideoStudioKey((k) => k + 1)
    setMode('video')
    toast.success(
      t(`Escena "${plan.title}" lista en Video IA`, `Scene "${plan.title}" ready in AI Video`),
    )
  }

  const animateAllScenesInVideoStudio = (messageId: string) => {
    const targetEntry = messages.find((m) => m.id === messageId)
    const batchPart = targetEntry?.parts?.find((p) => p.type === 'image_batch')
    const items = batchPart?.type === 'image_batch' ? batchPart.items.filter((i) => i.status === 'ready') : []
    if (items.length === 0) return
    const plans: VideoScenePlan[] = items.map((imgItem) => {
      const scene = findSceneById(messageId, imgItem.sceneId)
      return {
        id: imgItem.sceneId,
        title: scene.title || imgItem.label || imgItem.sceneId,
        durationSeconds: Math.max(2, Math.round(scene.duration_ms / 1000)),
        prompt: scene.visual_prompt || imgItem.label || imgItem.sceneId,
        cameraMotion: 'dolly-in',
        audioOrText: scene.narration || '',
        status: 'idle',
      }
    })
    setPendingVideoScenes(plans)
    setVideoStudioKey((k) => k + 1)
    setMode('video')
    toast.success(
      t(`${plans.length} escena(s) listas para animar en Video IA`, `${plans.length} scene(s) ready to animate in AI Video`),
    )
  }

  const approveImagesAndMount = async (messageId: string) => {
    if (requesting) return
    const targetEntry = messages.find((m) => m.id === messageId)
    const batchPart = targetEntry?.parts?.find((p) => p.type === 'image_batch')
    if (!batchPart || batchPart.type !== 'image_batch') return
    const recentScript = [...messages]
      .reverse()
      .flatMap((m) => m.parts ?? [])
      .find((p): p is Extract<MessagePart, { type: 'script' }> => p.type === 'script')
    const scenes: SceneSummary[] =
      recentScript?.scenes ??
      batchPart.items.map((item, idx) => ({
        scene_id: item.sceneId,
        index: idx,
        title: item.label || `Escena ${idx + 1}`,
        duration_ms: 5000,
        visual_prompt: item.label || '',
        narration: '',
      }))

    const approvedMessages = messages.map((entry) => {
      if (entry.id !== messageId || !entry.parts) return entry
      return {
        ...entry,
        parts: entry.parts.map((p) => (p.type === 'image_batch' ? { ...p, approved: true } : p)),
      }
    })
    persist(approvedMessages)

    const runId = `prod-${crypto.randomUUID()}`
    const assistantMsgId = crypto.randomUUID()
    const controller = new AbortController()
    activeRequestIdRef.current = runId
    abortControllerRef.current = controller
    const store = useAIChatStore.getState()
    store.startRun(runId, assistantMsgId, { skipInitialReasoning: true })
    setSubagentInspectParts([])
    setSubagentWindowOpen(true)
    setRequesting(true)
    try {
      const result = await finalizeProductionAfterImages({
        runId,
        scenes,
        imageItems: batchPart.items,
        signal: controller.signal,
        onEvent: (event) => useAIChatStore.getState().dispatchAgentEvent(event),
      })
      const finishedModel = useAIChatStore.getState().messagesById[assistantMsgId]
      if (finishedModel) {
        const entry = messageToChatEntry({ ...finishedModel, streaming: false })
        setSubagentInspectParts(finishedModel.parts)
        persist([...approvedMessages, entry])
      }
      if (!controller.signal.aborted) {
        toast.success(
          t('Escenas montadas en el timeline', 'Scenes mounted on timeline'),
          { description: `${result.audioCreated ? 'voz IA · ' : ''}+${result.clipsAdded} clips` },
        )
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    } finally {
      activeRequestIdRef.current = null
      abortControllerRef.current = null
      useAIChatStore.getState().finishActiveRun()
      setRequesting(false)
    }
  }

  const selectModel = (value: string) => {
    setSelectedKey(value)
    try {
      if (value) window.localStorage.setItem(modelKey(projectId, projectName), value)
      else window.localStorage.removeItem(modelKey(projectId, projectName))
    } catch { /* ignore */ }
  }
  const selectDepth = (value: AnalysisDepth) => {
    setDepth(value)
    try { window.localStorage.setItem('sparta-ai-analysis-depth', value) } catch { /* selection remains for this session */ }
  }

  const promptSuggestions = useMemo(() => [
    {
      icon: IconNleAspectRatio,
      label: t('Guía previa + Reel 9:16', 'Pre-video guide + 9:16 Reel'),
      text: t('Analiza mi proyecto y genera primero una guía previa de creación (objetivo, gancho de 3 s, escaleta de escenas y checklist en Sparta Video) y la propuesta inicial para un video vertical 9:16 de 15 segundos.', 'Analyze my project and generate a pre-video creation guide first (objective, 3s hook, scene breakdown, and Sparta Video checklist) plus an initial 15-second 9:16 vertical timeline setup.'),
    },
    {
      icon: IconNleMontage,
      label: t('Diagnóstico y mejoras', 'Sequence audit & edits'),
      text: t('Analiza en detalle los clips, el formato, el ritmo, los huecos y el audio actual de mi proyecto, señala mejoras concretas con tiempos reales y propón cambios aplicables.', 'Analyze my project clips, format, pacing, gaps, and audio in detail, highlight concrete findings with real timestamps, and propose actionable edits.'),
    },
    {
      icon: IconNleCaptions,
      label: t('Subtítulos dinámicos Pro', 'Dynamic Pro captions'),
      text: t('Genera una secuencia de subtítulos dinámicos estilo Hormozi Karaoke sincronizados con la duración del proyecto.', 'Generate a dynamic Hormozi Karaoke subtitle sequence synced with the project duration.'),
    },
    {
      icon: IconNleAudioMix,
      label: t('Nivelar mezcla de audio', 'Balance audio mix'),
      text: t('Revisa los clips de la secuencia y propón un balance de volumen y fades equilibrados usando sus IDs reales.', 'Review the sequence clips and propose a balanced volume and fade mix using their real IDs.'),
    },
  ], [])

  const sessionTokens = useMemo(
    () =>
      messages.reduce(
        (acc, msg) => acc + (msg.usage ? msg.usage.inputTokens + msg.usage.outputTokens : 0),
        0,
      ),
    [messages],
  )

  const slashActions = useMemo(
    () => [
      {
        cmd: '/stickman',
        label: t('Crear video Stickman 9:16', 'Create 9:16 Stickman video'),
        run: () =>
          setDraft(
            t(
              'Crea una guía previa y escaleta de escenas para una animación Stickman viral 9:16 de 30 segundos (gancho, conflicto, clímax y CTA).',
              'Create a pre-video guide and scene breakdown for a viral 30-second 9:16 Stickman animation (hook, conflict, climax, CTA).',
            ),
          ),
      },
      {
        cmd: '/subtitulos',
        label: t('Generar subtítulos Hormozi Karaoke', 'Generate Hormozi Karaoke captions'),
        run: () =>
          setDraft(
            t(
              'Genera una secuencia de subtítulos dinámicos estilo Hormozi Karaoke sincronizados con el proyecto.',
              'Generate a dynamic Hormozi Karaoke subtitle sequence synced with the project.',
            ),
          ),
      },
      {
        cmd: '/diagnostico',
        label: t('Auditar ritmo, huecos y audio', 'Audit pacing, gaps & audio'),
        run: () =>
          setDraft(
            t(
              'Analiza los clips, huecos, ritmo y mezcla de audio actual usando sus IDs reales y propón mejoras aplicables.',
              'Analyze current clips, gaps, pacing, and audio mix using their real IDs and propose actionable edits.',
            ),
          ),
      },
      {
        cmd: '/video',
        label: t('Abrir estudio de Video IA', 'Open AI Video Studio'),
        run: () => {
          setDraft('')
          setMode('video')
        },
      },
      {
        cmd: '/audio',
        label: t('Abrir estudio de Voz y Audio IA', 'Open AI Voice & Audio Studio'),
        run: () => {
          setDraft('')
          setMode('audio')
        },
      },
    ],
    [],
  )

  const matchingSlashActions = useMemo(() => {
    if (slashDismissed || !draft.startsWith('/') || draft.includes(' ')) return []
    const q = draft.toLowerCase()
    return slashActions.filter((item) => item.cmd.startsWith(q))
  }, [draft, slashActions, slashDismissed])

  useEffect(() => {
    if (!contextMenuOpen && matchingSlashActions.length === 0) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (
        contextMenuOpen &&
        !contextMenuRef.current?.contains(target) &&
        !contextTriggerRef.current?.contains(target)
      ) {
        setContextMenuOpen(false)
      }
      if (matchingSlashActions.length > 0 && !composerRef.current?.contains(target)) {
        setSlashDismissed(true)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setContextMenuOpen(false)
        setSlashDismissed(true)
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [contextMenuOpen, matchingSlashActions.length])

  const insertSelectedClipMention = () => {
    const state = useEditorStore.getState()
    const clip = state.tracks.flatMap((trk) => trk.clips).find((c) => c.id === state.selectedClipId)
    if (!clip) {
      toast.info(t('Selecciona un clip en la línea de tiempo primero', 'Select a clip on the timeline first'))
      return
    }
    const token = `@clip[${clip.id}:${clip.title}] `
    setDraft((prev) => (prev ? `${prev.trimEnd()} ${token}` : token))
    setContextMenuOpen(false)
  }

  const buildSubagentCards = (parts: MessagePart[], isRunning: boolean): SubagentCardModel[] => {
    const resolveModelInfo = (taskKey: string | undefined) => {
      if (!taskKey) return { name: t('Sin asignar', 'Unassigned'), kind: undefined }
      const idx = taskKey.indexOf('::')
      if (idx < 0) return { name: taskKey, kind: undefined }
      const pId = taskKey.slice(0, idx)
      const mId = taskKey.slice(idx + 2)
      const prof = registry.profiles.find((p) => p.id === pId)
      const mod = prof?.models.find((m) => m.id === mId)
      return { name: mod?.name ?? mId, kind: prof?.kind }
    }
    const imageBatch = parts.find((p) => p.type === 'image_batch')
    const imageItems = imageBatch?.type === 'image_batch' ? imageBatch.items : []
    const totalImages = imageItems.length
    const readyImages = imageItems.filter((i) => i.status === 'ready').length
    const failedImages = imageItems.filter((i) => i.status === 'error').length
    const activeImage = imageItems.find((i) => i.status === 'pending')
    const allImagesSettled = totalImages > 0 && readyImages + failedImages === totalImages
    const allImagesFailed = totalImages > 0 && failedImages === totalImages
    const audioPart = parts.find((p) => p.type === 'audio')
    const hasAudio = !!audioPart
    const audioDurLabel =
      audioPart?.type === 'audio' && audioPart.durationMs > 0
        ? `${Math.floor(audioPart.durationMs / 60000)}:${String(Math.round((audioPart.durationMs % 60000) / 1000)).padStart(2, '0')}`
        : undefined
    const diffPart = parts.find((p) => p.type === 'timeline_diff')
    const hasDiff = !!diffPart

    const visualStatus: SubagentCardModel['status'] =
      allImagesFailed
        ? 'error'
        : allImagesSettled
          ? 'complete'
          : isRunning
            ? 'running'
            : totalImages > 0
              ? 'error'
              : 'pending'
    const voiceStatus: SubagentCardModel['status'] = hasAudio
      ? 'complete'
      : isRunning && (allImagesSettled || totalImages === 0)
        ? 'running'
        : 'pending'
    const editorStatus: SubagentCardModel['status'] = hasDiff
      ? 'complete'
      : isRunning && hasAudio
        ? 'running'
        : 'pending'

    const imgInfo = resolveModelInfo(registry.assignments.image)
    const voiceInfo = resolveModelInfo(registry.assignments.voice)

    return [
      {
        id: 'director',
        role: t('Director', 'Director'),
        action: t('Escaleta aprobada', 'Approved script'),
        modelName: selected?.model.name ?? t('Guion', 'Script'),
        providerKind: selected?.profile.kind,
        detail: totalImages > 0 ? `${totalImages} ${t('escenas', 'scenes')}` : undefined,
        status: 'complete',
      },
      {
        id: 'visual',
        role: t('Visual', 'Visual'),
        action:
          allImagesFailed || (!isRunning && readyImages === 0 && totalImages > 0)
            ? t(`Sin imágenes (0/${totalImages})`, `No images (0/${totalImages})`)
            : allImagesSettled || (!isRunning && readyImages > 0)
              ? t(`${readyImages}/${totalImages} escenas listas`, `${readyImages}/${totalImages} scenes ready`)
              : activeImage?.label
                ? activeImage.label
                : t(`Generando (${readyImages}/${totalImages})`, `Generating (${readyImages}/${totalImages})`),
        modelName: imgInfo.name,
        providerKind: imgInfo.kind,
        detail: activeImage?.label ? `${readyImages + 1}/${totalImages}` : undefined,
        status: visualStatus,
      },
      {
        id: 'voice',
        role: t('Voz', 'Voice'),
        action: hasAudio
          ? t('Locución lista', 'Narration ready')
          : voiceStatus === 'running'
            ? t('Sintetizando locución…', 'Synthesizing narration…')
            : t('Locución TTS', 'TTS narration'),
        modelName: voiceInfo.name,
        providerKind: voiceInfo.kind,
        detail: audioDurLabel,
        status: voiceStatus,
      },
      {
        id: 'editor',
        role: t('Montador', 'Editor'),
        action: hasDiff
          ? t('Timeline actualizado', 'Timeline updated')
          : editorStatus === 'running'
            ? t('Colocando clips y subtítulos…', 'Placing clips & captions…')
            : t('Timeline y subtítulos', 'Timeline & captions'),
        modelName: 'Sparta NLE',
        detail: diffPart?.type === 'timeline_diff' ? `+${diffPart.added} clips` : undefined,
        status: editorStatus,
      },
    ]
  }

  const renderProductionSubagent = (parts: MessagePart[], isRunning: boolean) => {
    const cards = buildSubagentCards(parts, isRunning)
    const imageBatch = parts.find((p) => p.type === 'image_batch')
    const imageItems = imageBatch?.type === 'image_batch' ? imageBatch.items : []
    const totalImages = imageItems.length
    const readyImages = imageItems.filter((i) => i.status === 'ready').length
    const allImagesFailed = totalImages > 0 && imageItems.every((i) => i.status === 'error')
    const audioPart = parts.find((p) => p.type === 'audio')
    const hasAudio = !!audioPart
    const audioDurLabel =
      audioPart?.type === 'audio' && audioPart.durationMs > 0
        ? `${Math.floor(audioPart.durationMs / 60000)}:${String(Math.round((audioPart.durationMs % 60000) / 1000)).padStart(2, '0')}`
        : undefined
    const diffPart = parts.find((p) => p.type === 'timeline_diff')
    const hasDiff = !!diffPart
    const overallStatus = isRunning
      ? 'running'
      : allImagesFailed && !hasAudio && !hasDiff
        ? 'error'
        : 'complete'
    const summaryModel = isRunning
      ? selected?.model.name
      : `${readyImages}/${totalImages} img${hasAudio ? ` · voz ${audioDurLabel ?? 'IA'}` : ''}${diffPart?.type === 'timeline_diff' ? ` · +${diffPart.added} clips` : ''}`

    return (
      <div className="mb-2 flex items-start justify-between gap-1">
        <Subagent
          className="my-0 min-w-0 flex-1"
          defaultOpen={isRunning}
          name={t('Orquestador de producción', 'Production orchestrator')}
          model={summaryModel}
          task={t('Subagentes: guion → imágenes → voz → montaje en timeline', 'Subagents: script → images → voice → timeline edit')}
          status={overallStatus}
          steps={cards.map((c) => ({
            id: c.id,
            label: `${c.role} · ${c.action}`,
            model: c.modelName,
            detail: c.detail,
            status: c.status,
          }))}
        />
        <button
          type="button"
          onClick={() => {
            setSubagentInspectParts(parts)
            setSubagentWindowOpen(true)
          }}
          title={t('Abrir ventana de Subagentes', 'Open Subagents window')}
          aria-label={t('Abrir ventana de Subagentes', 'Open Subagents window')}
          className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
        >
          <Maximize2 size={11} />
        </button>
      </div>
    )
  }

  const isProdStreaming = Boolean(requesting && activeRun?.runId.startsWith('prod-') && streamingMessage)
  const activeSubagentParts = isProdStreaming && streamingMessage ? streamingMessage.parts : subagentInspectParts

  return <aside className={`assistant-panel relative ${open ? '' : 'hidden'}`}>
    <SubagentStudioWindow
      open={subagentWindowOpen}
      isRunning={isProdStreaming}
      agents={buildSubagentCards(activeSubagentParts, isProdStreaming)}
      parts={activeSubagentParts}
      onClose={() => setSubagentWindowOpen(false)}
      onStop={isProdStreaming ? stopCurrentRequest : undefined}
      onPlayTimeline={() => {
        setPlayhead(0)
        useEditorStore.getState().setPlaying(true)
      }}
    />
    {historyOpen && (
      <ChatHistoryDrawer
        threads={savedThreads}
        activeThreadId={activeThread?.id ?? ''}
        canCreateNew={canStartNewThread}
        onSelectThread={selectThread}
        onNewThread={startNewThread}
        onDeleteThread={deleteThread}
        onClose={() => setHistoryOpen(false)}
      />
    )}
    {transcriptOpen && <TranscriptReview cues={transcript} pauses={silenceSuggestions} frameRate={sequence.frameRate} onClose={() => setTranscriptOpen(false)} onSeek={setPlayhead} onCut={applySilenceCut} onTranscribe={() => void runLocalTranscription()} busy={transcriptBusy} />}
    <div className="assistant-heading">
      <IconButton
        label={t('Historial de chats', 'Chat history')}
        onClick={() => setHistoryOpen(true)}
      >
        <MessageSquare size={14} />
      </IconButton>
      <div className="assistant-heading-copy">
        <strong className="truncate">{activeThread?.title || 'Sparta AI'}</strong>
        <span>
          {selected ? `${selected.profile.name} · ${selected.model.name}` : t('Conecta un modelo de texto', 'Connect a text model')}
          {sessionTokens > 0 ? ` · ${sessionTokens.toLocaleString()} tok` : ''}
        </span>
      </div>
      <IconButton
        label={
          canStartNewThread
            ? t('Nuevo chat', 'New chat')
            : t('Escribe un mensaje antes de crear otro chat', 'Send a message before starting another chat')
        }
        disabled={!canStartNewThread}
        onClick={startNewThread}
      >
        <SquarePen size={13} />
      </IconButton>
      <button className="subtle-button" title={t('Cerrar asistente', 'Close assistant')} aria-label={t('Cerrar asistente', 'Close assistant')} onClick={onClose}><ChevronRight size={16} /></button>
    </div>
    {(mode === 'video' || mode === 'audio') && (
      <div className="flex items-center justify-between border-b border-border/70 bg-secondary/25 px-3 py-1.5">
        <Button type="button" variant="ghost" size="xs" onClick={() => setMode('edit')} className="gap-1 px-1.5 text-[11px]">
          <ArrowLeft size={12} />
          {t('Volver al chat', 'Back to chat')}
        </Button>
        <span className="text-[10.5px] font-semibold text-muted-foreground">
          {mode === 'video' ? t('Video IA', 'AI Video') : t('Audio IA', 'AI Audio')}
        </span>
      </div>
    )}
    {transcriptBusy && transcriptStatus && (
      <div className="border-b border-border/70 px-3 py-1.5">
        <Marker role="status" className="w-full text-[10.5px]">
          <MarkerIcon className="size-4 bg-primary/15 text-primary"><Spinner className="size-2.5 text-primary" /></MarkerIcon>
          <MarkerContent className="truncate text-muted-foreground shimmer">{transcriptStatus}</MarkerContent>
        </Marker>
      </div>
    )}
    <div className="chat-content" ref={feedRef} onScroll={updateScrollFollow}>
      {mode === 'audio' ? (
        <AudioGenerationPanel />
      ) : mode === 'video' ? (
        <VideoGenerationPanel
          key={videoStudioKey}
          initialScenes={pendingVideoScenes}
        />
      ) : <>
        {!messages.length && !requesting && <div className="chat-welcome p-1">
          <Card className="mb-3 gap-1.5 border-border/60 bg-secondary/25">
            <CardHeader className="pb-0 pt-3">
              <div>
                <CardTitle className="text-[13px]">
                  {selected
                    ? mode === 'create'
                      ? t('Planea tu video con guía previa', 'Plan your video with a pre-guide')
                      : t('¿En qué trabajamos?', 'What are we working on?')
                    : t('Configura un modelo para empezar', 'Set up a model to get started')}
                </CardTitle>
                <CardDescription className="mt-1 text-[11.5px]">
                  {selected
                    ? mode === 'create'
                      ? t('Describe tu idea y Sparta generará primero una guía de escenas y checklist antes de montar la secuencia.', 'Describe your idea and Sparta will first build a scene guide and checklist before setting up the timeline.')
                      : t('Analiza la secuencia actual y aplica cambios directos sobre clips, subtítulos y audio.', 'Analyze the current sequence and apply direct changes to clips, captions, and audio.')
                    : t('Agrega un proveedor y carga un modelo con capacidad de texto desde Preferencias → IA y Proveedores.', 'Add a provider and load a text-capable model in Preferences → AI Providers.')}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 pb-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('Formato y duración rápidos', 'Quick format & duration')}>
                {(['9:16', '16:9', '1:1'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={quickFormat === fmt}
                    onClick={() => setQuickFormat(fmt)}
                    className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer ${
                      quickFormat === fmt
                        ? 'border-primary/50 bg-primary/15 text-primary font-semibold'
                        : 'border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
                <span className="mx-0.5 text-border">·</span>
                {(['15s', '30s', '60s'] as const).map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    aria-pressed={quickDuration === dur}
                    onClick={() => setQuickDuration(dur)}
                    className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] transition-colors cursor-pointer ${
                      quickDuration === dur
                        ? 'border-primary/50 bg-primary/15 text-primary font-semibold'
                        : 'border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {dur}
                  </button>
                ))}
              </div>
              <Suggestions>
                {promptSuggestions.map((item, idx) => {
                  const Icon = item.icon
                  return (
                    <Suggestion
                      key={idx}
                      icon={<Icon size={13} />}
                      onClick={() => setDraft(`${item.text} (${quickFormat}, ${quickDuration})`)}
                    >
                      {item.label}
                    </Suggestion>
                  )
                })}
              </Suggestions>
            </CardContent>
          </Card>
        </div>}
        {hasOlderMessages && (
          <div className="mb-2 flex justify-center">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={loadingOlder}
              onClick={() => void loadOlderMessages()}
              className="h-6 rounded-full px-3 text-[10px]"
            >
              {loadingOlder
                ? t('Cargando historial…', 'Loading history…')
                : t('Cargar mensajes anteriores', 'Load older messages')}
            </Button>
          </div>
        )}
        {messages.length > 0 && (
          <VirtualizedMessageList
            items={messages}
            scrollElementRef={feedRef}
            renderItem={(message, messageIndex) => {
          const proposal =
            message.role === 'assistant'
              ? (parseToolCallProposal(message.toolCalls) ?? extractAIProposal(message.content))
              : null
          const standaloneGuide = message.role === 'assistant' && !proposal ? extractAIVideoGuide(message.content) : null
          const guide = proposal?.guide ?? standaloneGuide
          const hasStructuredPayload = Boolean(proposal || guide)
          const visibleText = message.role === 'assistant' ? getVisibleAssistantText(message.content, hasStructuredPayload) : message.content
          const isLatestAssistant = message.role === 'assistant' && messageIndex === messages.length - 1
          if (message.role === 'user') {
            const isEditing = editingMessageId === message.id
            return (
              <Message from="user" data-message-id={message.id} key={message.id}>
                <div className={isEditing ? 'w-full min-w-0 max-w-2xl' : 'flex max-w-[88%] flex-col items-end'}>
                  {isEditing ? (
                    <div className="flex flex-col gap-2">
                      <PromptInputTextarea
                        value={editingDraft}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        rows={6}
                        autoFocus
                        aria-label={t('Editar mensaje', 'Edit message')}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return
                          if (e.key === 'Escape') {
                            setEditingMessageId(null)
                            setEditingDraft('')
                          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault()
                            void resendFromUserMessage(messageIndex, editingDraft)
                          }
                        }}
                        className="min-h-36 max-h-[50vh] resize-y border-b border-border px-1 py-2 text-sm focus:border-primary"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingMessageId(null)
                            setEditingDraft('')
                          }}
                        >
                          {t('Cancelar', 'Cancel')}
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={requesting || !selected || !editingDraft.trim()}
                          onClick={() => void resendFromUserMessage(messageIndex, editingDraft)}
                          className="gap-1"
                        >
                          <Send size={13} />
                          {t('Guardar y enviar', 'Save & send')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <MessageContent from="user" className="max-w-full">
                        <MessageView message={chatEntryToMessage(message)} />
                      </MessageContent>
                      <MessageActions className="mt-1 justify-end gap-0.5">
                        <MessageAction
                          tooltip={t('Editar mensaje', 'Edit message')}
                          disabled={requesting}
                          onClick={() => {
                            setEditingMessageId(message.id)
                            setEditingDraft(message.content)
                          }}
                        >
                          <Pencil size={12} />
                        </MessageAction>
                        <MessageAction
                          tooltip={t('Reenviar mensaje', 'Resend message')}
                          disabled={requesting || !selected}
                          onClick={() => void resendFromUserMessage(messageIndex)}
                        >
                          <RotateCcw size={12} />
                        </MessageAction>
                        <MessageAction
                          tooltip={copiedMessageId === message.id ? t('Copiado', 'Copied') : t('Copiar mensaje', 'Copy message')}
                          onClick={() => copyMessage(message.id, message.content)}
                        >
                          {copiedMessageId === message.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                        </MessageAction>
                      </MessageActions>
                    </>
                  )}
                </div>
              </Message>
            )
          }

          const baseModel = chatEntryToMessage(message)
          const hasScriptPart = baseModel.parts.some((p) => p.type === 'script')
          const displayModel =
            message.role === 'assistant' &&
            guide &&
            (guide.scenes?.length ?? 0) > 0 &&
            !hasScriptPart
              ? {
                  ...baseModel,
                  parts: [...baseModel.parts, guideToScriptPart(guide, `script-${message.id}`)],
                }
              : baseModel
          const rendersScriptCard = displayModel.parts.some((p) => p.type === 'script')
          const isProductionMessage =
            message.role === 'assistant' &&
            !displayModel.parts.some((p) => p.type === 'production') &&
            displayModel.parts.some((p) => p.type === 'image_batch' || p.type === 'timeline_diff')

          return (
            <Message from={message.role} data-message-id={message.id} key={message.id}>
              {message.role === 'assistant' && (
                <MessageAvatar>
                  <IconNleAssistant size={12} />
                </MessageAvatar>
              )}
              <MessageContent from={message.role}>
                {isProductionMessage && renderProductionSubagent(displayModel.parts, false)}
                <MessageView
                  message={displayModel}
                  context={{
                    isStreaming: retryingMessageId === message.id ? true : undefined,
                    activeModelLabel: selected?.model.name,
                    hasStructuredPayload,
                    handledToolNames: proposal ? HANDLED_TOOL_NAMES : undefined,
                    onRetry: isLatestAssistant ? () => void regenerateLast() : undefined,
                    onApproveScript: (_scriptId, approvedScenes, prodOptions) => {
                      void runProductionInChat(approvedScenes, guide?.objective, message.id, prodOptions)
                    },
                    onRegenerateScene: (sceneId) => {
                      void regenerateSceneInChat(message.id, sceneId)
                    },
                    onRegenerateFailedScenes: (sceneIds) => {
                      void regenerateFailedScenesInChat(message.id, sceneIds)
                    },
                    onAnimateScene: (sceneId) => {
                      animateSceneInVideoStudio(message.id, sceneId)
                    },
                    onAnimateAllScenes: () => {
                      animateAllScenesInVideoStudio(message.id)
                    },
                    onApproveImages: () => {
                      void approveImagesAndMount(message.id)
                    },
                    onOpenProviderSettings: onOpenPreferences,
                    onUndoCheckpoint: () => {
                      useEditorStore.getState().undo()
                      toast.info(t('Cambios de timeline deshechos', 'Timeline changes undone'))
                    },
                    onPlayTimeline: () => {
                      setPlayhead(0)
                      useEditorStore.getState().setPlaying(true)
                    },
                    onOpenExport,
                  }}
                />
                {guide && !rendersScriptCard && (
                  <VideoGuideCard
                    guide={guide}
                    onSendToVideoStudio={(selectedGuide) => {
                      const scenes = parseGuideToVideoScenes(selectedGuide)
                      setPendingVideoScenes(scenes)
                      setVideoStudioKey((k) => k + 1)
                      setMode('video')
                      toast.success(t(`${scenes.length} escena(s) listas en Video IA`, `${scenes.length} scene(s) ready in AI Video`))
                    }}
                  />
                )}
                {proposal && (
                  <ProposalActionCard
                    proposal={proposal}
                    onUndo={() => useEditorStore.getState().undo()}
                    onApply={(item) => {
                      const result = applyAIOperations(item.operations)
                      if (result.applied > 0) {
                        toast.success(t(`${result.applied} cambio(s) aplicados al proyecto`, `${result.applied} change(s) applied to project`), {
                          description: item.title,
                        })
                      } else {
                        toast.warning(t('No se pudieron aplicar las operaciones', 'Could not apply operations'))
                      }
                      return result
                    }}
                  />
                )}
                {message.role === 'assistant' && !isProductionMessage && (
                  <MessageActions className="gap-0.5">
                    <MessageAction
                      tooltip={copiedMessageId === message.id ? t('Copiado', 'Copied') : t('Copiar respuesta', 'Copy response')}
                      onClick={() => copyMessage(message.id, visibleText || message.content)}
                    >
                      {copiedMessageId === message.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                    </MessageAction>
                    {isLatestAssistant && (
                      <MessageAction
                        tooltip={t('Regenerar respuesta', 'Regenerate response')}
                        disabled={requesting || !selected}
                        onClick={() => void regenerateLast()}
                      >
                        <RotateCcw size={12} />
                      </MessageAction>
                    )}
                    {message.usage && (message.usage.inputTokens > 0 || message.usage.outputTokens > 0) && (
                      <span className="ml-auto font-mono text-[9.5px] text-muted-foreground/80">
                        {message.usage.inputTokens + message.usage.outputTokens} tok
                        {message.elapsedSeconds ? ` · ${message.elapsedSeconds.toFixed(1)}s` : ''}
                      </span>
                    )}
                  </MessageActions>
                )}
              </MessageContent>
            </Message>
          )
        }}
          />
        )}
        {requesting && activeRun && streamingMessage && (
          <Message from="assistant" data-message-id={streamingMessage.id}>
            <MessageAvatar>
              <IconNleAssistant size={12} />
            </MessageAvatar>
            <MessageContent from="assistant">
              <MessageView
                message={streamingMessage}
                context={{
                  activeModelLabel: selected?.model.name,
                  onStop: stopCurrentRequest,
                }}
              />
            </MessageContent>
          </Message>
        )}
        {activeExport && (
          <div className="mb-2">
            <ExportCard
              part={activeExport}
              onCancel={cancelActiveExport ? () => cancelActiveExport() : undefined}
            />
          </div>
        )}
        {error && <p className="assistant-chat-error" role="alert">{error}</p>}
      </>}
    </div>
    {mode !== 'audio' && mode !== 'video' && showLatestButton && <button type="button" className="assistant-jump-latest" onClick={jumpToLatest}><ArrowDown size={13} /> {t('Ir a la respuesta', 'Jump to latest')}</button>}
    {mode !== 'audio' && mode !== 'video' && (
      <PromptInput
        ref={composerRef}
        onSubmit={(event) => {
          event.preventDefault()
          setContextMenuOpen(false)
          setSlashDismissed(false)
          void send()
        }}
      >
        {matchingSlashActions.length > 0 && (
          <div className="absolute bottom-full left-0 right-0 z-30 mb-1.5 overflow-hidden rounded-xl border border-border bg-popover p-1.5 shadow-xl">
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('Acciones rápidas', 'Quick actions')}
            </div>
            {matchingSlashActions.map((item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={item.run}
                className="group flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-secondary cursor-pointer"
              >
                <span className="font-mono font-medium text-foreground">{item.cmd}</span>
                <span className="truncate text-[11px] text-muted-foreground">{item.label}</span>
              </button>
            ))}
          </div>
        )}
        {contextMenuOpen && (
          <div
            ref={contextMenuRef}
            className="absolute bottom-full left-0 z-30 mb-1.5 min-w-[244px] overflow-hidden rounded-xl border border-border bg-popover p-1.5 shadow-xl"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('Añadir contexto', 'Add context')}
            </div>
            <button
              type="button"
              onClick={insertSelectedClipMention}
              className="group flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-secondary cursor-pointer"
            >
              <AtSign size={14} className="shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
              <span className="flex-1">{t('Mencionar clip seleccionado', 'Mention selected clip')}</span>
              <span className="font-mono text-[10px] text-muted-foreground">@</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setContextMenuOpen(false)
                setMode('video')
              }}
              className="group flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-secondary cursor-pointer"
            >
              <Clapperboard size={14} className="shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
              <span>{t('Estudio de Video IA', 'AI Video Studio')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setContextMenuOpen(false)
                setMode('audio')
              }}
              className="group flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-secondary cursor-pointer"
            >
              <Mic2 size={14} className="shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
              <span>{t('Estudio de Voz y Audio IA', 'AI Voice & Audio Studio')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setContextMenuOpen(false)
                setTranscriptOpen(true)
              }}
              className="group flex w-full items-center justify-between gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-secondary cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <AudioLines size={14} className="shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
                <span>{t('Transcripción local', 'Local transcript')}</span>
              </span>
              {transcript.length > 0 && (
                <span className="rounded-full bg-secondary px-1.5 text-[10px] font-medium text-muted-foreground">
                  {transcript.length}
                </span>
              )}
            </button>
          </div>
        )}
        <PromptInputTextarea
          aria-label={t('Mensaje para Sparta AI', 'Message for Sparta AI')}
          placeholder={
            mode === 'create'
              ? t('Describe tu video, @ para contexto, / para acciones', 'Describe your video, @ to mention, / for actions')
              : t('Pregunta lo que sea, @ para contexto, / para acciones', 'Ask anything, @ to mention, / for actions')
          }
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setSlashDismissed(false)
            if (contextMenuOpen) setContextMenuOpen(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setContextMenuOpen(false)
              setSlashDismissed(true)
            } else if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              if (matchingSlashActions.length > 0) {
                matchingSlashActions[0].run()
              } else {
                void send()
              }
            }
          }}
        />
        <PromptInputFooter>
          <PromptInputTools className="min-w-0 flex-1 gap-0.5">
            <Tooltip content={t('Añadir contexto', 'Add Context')} side="top">
              <button
                ref={contextTriggerRef}
                type="button"
                onClick={() => setContextMenuOpen((prev) => !prev)}
                aria-label={t('Añadir contexto', 'Add Context')}
                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground cursor-pointer ${
                  contextMenuOpen ? 'bg-secondary text-foreground' : ''
                }`}
              >
                <Plus size={15} />
              </button>
            </Tooltip>
            <ModelSelector
              variant="ghost"
              value={selectedKeyValue}
              onValueChange={selectModel}
              options={options.map(({ key, profile, model }) => ({
                value: key,
                label: model.name,
                sublabel: model.id,
                icon: <ProviderLogo kind={profile.kind} size={13} />,
              }))}
              placeholder={t('Modelo', 'Model')}
              ariaLabel={t('Modelo de texto', 'Text model')}
              className="max-w-[165px]"
            />
            <ModelSelector
              variant="ghost"
              value={depth}
              onValueChange={(value) => selectDepth(value as AnalysisDepth)}
              options={[
                { value: 'concise', label: t('Breve', 'Concise') },
                { value: 'balanced', label: t('Media', 'Medium') },
                { value: 'deep', label: t('Profunda', 'Deep') },
              ]}
              placeholder={t('Media', 'Medium')}
              ariaLabel={t('Profundidad de análisis', 'Analysis depth')}
              showIcon={false}
              className="w-[74px] shrink-0 text-muted-foreground"
            />
          </PromptInputTools>
          <div className="flex shrink-0 items-center gap-1">
            <Tooltip content={t('Transcripción y voz', 'Transcript & voice')} side="top">
              <button
                type="button"
                onClick={() => setTranscriptOpen(true)}
                aria-label={t('Transcripción y limpieza local', 'Local transcript & cleanup')}
                className="relative inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground cursor-pointer"
              >
                <Mic2 size={14} />
                {transcript.length > 0 && (
                  <span className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" />
                )}
              </button>
            </Tooltip>
            <PromptInputSubmit
              status={requesting ? 'streaming' : 'ready'}
              onStop={stopCurrentRequest}
              aria-label={t('Enviar mensaje', 'Send message')}
              title={!selected ? t('Selecciona un modelo de texto', 'Select a text model') : t('Enviar mensaje', 'Send message')}
              disabled={!draft.trim() || !selected}
            />
          </div>
        </PromptInputFooter>
      </PromptInput>
    )}
    <div className="assistant-disclaimer"><LockKeyhole size={10} /> {mode === 'audio' || mode === 'video' ? t('Generación con API externa o servidor local conectado', 'Generation via connected external API or local server') : t('Las solicitudes se envían al proveedor del modelo seleccionado', 'Requests are sent to the selected model provider')}</div>
  </aside>
}
