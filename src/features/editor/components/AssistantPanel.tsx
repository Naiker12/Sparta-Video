import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  AudioLines,
  Braces,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Copy,
  LockKeyhole,
  MessageSquare,
  Mic2,
  Pencil,
  RotateCcw,
  Send,
  Square,
  SquarePen,
} from 'lucide-react'
import { IconButton } from './controls'
import { Button } from '../../../shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/ui/card'
import { Marker, MarkerContent, MarkerIcon } from '../../../shared/ui/marker'
import { Spinner } from '../../../shared/ui/spinner'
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
  PromptInputHeader,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  Suggestion,
  Suggestions,
} from '../../../shared/ui/ai-elements'
import { AssistantThinkingCard, ProposalActionCard, VideoGuideCard } from './AssistantCards'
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
import { readProviderRegistry, supportsTextChatKind, type ProviderRegistry } from '../services/ai-provider-registry'
import { cancelAIChat, streamAIChat, type AnalysisDepth, type ChatPhase } from '../services/ai-chat'
import {
  createEmptyThread,
  deriveThreadTitle,
  readChatThreads,
  writeChatThreads,
  type ChatEntry,
  type ChatThread,
} from '../services/ai-chat-threads'
import { applyAIOperations, extractAIProposal, extractAIVideoGuide } from '../services/ai-operations'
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
}
type Mode = AssistantMode
const HISTORY_LIMIT = 40
const modelKey = (projectId?: string, projectName?: string) => {
  if (projectId) return `sparta-ai-chat-model:id:${projectId}`
  return `sparta-ai-chat-model:${encodeURIComponent(projectName || 'default')}`
}
function getVisibleAssistantText(content: string, hasStructuredPayload: boolean) {
  if (!hasStructuredPayload) return content
  return content
    .replace(/```(?:json)?\s*[\s\S]*?\s*```/gi, '')
    // Remove orphaned headings like "5️⃣ Bloque JSON actualizado" or "### Propuesta JSON"
    .replace(/^\s*(?:#{1,4}\s*|\*{1,2})?(?:\d+[.)]?\s*|[\u0030-\u0039]\uFE0F?\u20E3\s*)?(?:bloque\s+json|json\s+(?:actualizado|de\s+propuesta|final)|propuesta\s+json)[^\n]*$/gim, '')
    // Collapse consecutive horizontal rules left behind after stripping JSON
    .replace(/(?:^\s*---+\s*$\n?){2,}/gm, '---\n')
    .replace(/(?:^\s*---+\s*$\n?)+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
function renderAssistantText(content: string, hasStructuredPayload: boolean) {
  const lines = getVisibleAssistantText(content, hasStructuredPayload).split(/\r?\n/)
  const blocks: { type: 'paragraph' | 'heading' | 'list' | 'checklist' | 'code' | 'quote' | 'table' | 'hr'; text: string; level?: number; rows?: string[][]; checks?: { checked: boolean; text: string }[] }[] = []
  let paragraph: string[] = []
  let list: string[] = []
  let checks: { checked: boolean; text: string }[] = []
  let code: string[] | null = null
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
  }
  const flushList = () => {
    if (list.length) blocks.push({ type: 'list', text: list.join('\n') })
    list = []
  }
  const flushChecks = () => {
    if (checks.length) blocks.push({ type: 'checklist', text: '', checks })
    checks = []
  }
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]
    if (/^\s*```/.test(line)) {
      flushParagraph(); flushList(); flushChecks()
      if (code) { blocks.push({ type: 'code', text: code.join('\n') }); code = null }
      else code = []
      continue
    }
    if (code) { code.push(line); continue }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushParagraph(); flushList(); flushChecks()
      blocks.push({ type: 'hr', text: '' })
      continue
    }
    if (line.includes('|') && /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[lineIndex + 1] ?? '')) {
      flushParagraph(); flushList(); flushChecks()
      const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
      const rows = [cells(line)]
      lineIndex += 2
      while (lineIndex < lines.length && lines[lineIndex].includes('|') && lines[lineIndex].trim()) {
        rows.push(cells(lines[lineIndex]))
        lineIndex += 1
      }
      lineIndex -= 1
      blocks.push({ type: 'table', text: '', rows })
      continue
    }
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/)
    if (heading) { flushParagraph(); flushList(); flushChecks(); blocks.push({ type: 'heading', text: heading[2], level: heading[1].length }); continue }
    const quote = line.match(/^\s*>\s?(.*)$/)
    if (quote) { flushParagraph(); flushList(); flushChecks(); blocks.push({ type: 'quote', text: quote[1] }); continue }
    const checkItem = line.match(/^\s*(?:[-*•]\s+)?\[([ xX]?)\]\s+(.+)$/)
    if (checkItem) {
      flushParagraph(); flushList()
      checks.push({ checked: checkItem[1].toLowerCase() === 'x', text: checkItem[2] })
      continue
    }
    const item = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)$/)
    if (item) { flushParagraph(); flushChecks(); list.push(item[1]); continue }
    if (!line.trim()) { flushParagraph(); flushList(); flushChecks(); continue }
    flushList(); flushChecks()
    paragraph.push(line.trim())
  }
  flushParagraph(); flushList(); flushChecks()
  if (code?.length && !hasStructuredPayload) blocks.push({ type: 'code', text: code.join('\n') })
  return blocks.map((block, index) => {
    if (block.type === 'hr') return <hr className="my-2.5 border-0 border-t border-border/60" key={index} />
    if (block.type === 'heading') return <strong className={`assistant-markdown-heading level-${block.level}`} key={index}>{renderInline(block.text)}</strong>
    if (block.type === 'checklist') return (
      <ul className="my-1.5 list-none space-y-1 pl-0" key={index}>
        {block.checks?.map((item, itemIndex) => (
          <li key={itemIndex} className="flex items-start gap-1.5 text-[11px] leading-snug">
            {item.checked ? <CheckSquare size={13} className="mt-0.5 shrink-0 text-emerald-400" /> : <Square size={13} className="mt-0.5 shrink-0 text-muted-foreground/75" />}
            <span>{renderInline(item.text)}</span>
          </li>
        ))}
      </ul>
    )
    if (block.type === 'list') return <ul key={index}>{block.text.split('\n').map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ul>
    if (block.type === 'quote') return <blockquote key={index}>{renderInline(block.text)}</blockquote>
    if (block.type === 'table') return <div className="assistant-table-scroller" key={index}><table><thead><tr>{block.rows?.[0]?.map((cell, cellIndex) => <th key={cellIndex}>{renderInline(cell)}</th>)}</tr></thead><tbody>{block.rows?.slice(1).map((row, rowIndex) => <tr key={rowIndex}>{block.rows?.[0]?.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] ?? '')}</td>)}</tr>)}</tbody></table></div>
    if (block.type === 'code') return <details className="assistant-code-details" key={index}>
      <summary><span><Braces size={13} /> {t('Ver detalles técnicos', 'View technical details')} <span className="assistant-code-language">{/^\s*(?:\{|\[)/.test(block.text) ? 'JSON' : 'CODE'}</span></span><ChevronDown size={13} /></summary>
      <pre><code>{block.text}</code></pre>
    </details>
    return <p key={index}>{renderInline(block.text)}</p>
  })
}
function renderInline(text: string) {
  return text.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).filter(Boolean).map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
    if (link) return <a key={index} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>
    if (part.startsWith('*') && part.endsWith('*')) return <em key={index}>{part.slice(1, -1)}</em>
    return part
  })
}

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

function AssistantPanelSession({ open, onClose, projectName, projectId, activeMode, onModeChange }: Props) {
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
  const [streamPhase, setStreamPhase] = useState<ChatPhase>('readingContext')
  const [streamPhaseDetail, setStreamPhaseDetail] = useState<string | undefined>(undefined)
  const [streamReasoning, setStreamReasoning] = useState('')
  const [streamText, setStreamText] = useState('')
  const activeRequestIdRef = useRef<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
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

  const runChatRequest = async (history: ChatEntry[]) => {
    if (!selected) return
    const requestId = `chat-${crypto.randomUUID()}`
    const controller = new AbortController()
    activeRequestIdRef.current = requestId
    abortControllerRef.current = controller
    setStreamPhase('readingContext')
    setStreamPhaseDetail(undefined)
    setStreamReasoning('')
    setStreamText('')
    setRequesting(true)
    try {
      const answer = await streamAIChat({
        requestId,
        profile: selected.profile,
        modelId: selected.model.id,
        messages: history.map(({ role, content }) => ({ role, content })),
        projectContext: buildProjectContext(),
        mode: mode === 'create' ? 'create' : 'edit',
        depth,
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'phase') {
            setStreamPhase(event.phase)
            setStreamPhaseDetail(event.detail ?? undefined)
          } else if (event.type === 'reasoning') {
            setStreamReasoning((prev) => prev + event.text)
          } else if (event.type === 'text') {
            setStreamText((prev) => prev + event.delta)
          }
        },
      })
      const assistantMessage: ChatEntry = { id: crypto.randomUUID(), role: 'assistant', content: answer }
      persist([...history, assistantMessage])
    } catch (reason) {
      const isCancelled = controller.signal.aborted || (reason instanceof Error && /cancel|abort/i.test(reason.message))
      if (!isCancelled) {
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    } finally {
      activeRequestIdRef.current = null
      abortControllerRef.current = null
      setRequesting(false)
      setStreamReasoning('')
      setStreamText('')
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

  return <aside className={`assistant-panel relative ${open ? '' : 'hidden'}`}>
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
        <span>{selected ? `${selected.profile.name} · ${selected.model.name}` : t('Conecta un modelo de texto', 'Connect a text model')}</span>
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
            <CardContent className="pb-3 pt-1">
              <Suggestions>
                {promptSuggestions.map((item, idx) => {
                  const Icon = item.icon
                  return (
                    <Suggestion key={idx} icon={<Icon size={13} />} onClick={() => setDraft(item.text)}>
                      {item.label}
                    </Suggestion>
                  )
                })}
              </Suggestions>
            </CardContent>
          </Card>
        </div>}
        {messages.map((message, messageIndex) => {
          const proposal = message.role === 'assistant' ? extractAIProposal(message.content) : null
          const standaloneGuide = message.role === 'assistant' && !proposal ? extractAIVideoGuide(message.content) : null
          const guide = proposal?.guide ?? standaloneGuide
          const hasStructuredPayload = Boolean(proposal || guide)
          const visibleText = message.role === 'assistant' ? getVisibleAssistantText(message.content, hasStructuredPayload) : message.content
          const isLatestAssistant = message.role === 'assistant' && messageIndex === messages.length - 1
          if (message.role === 'user') {
            const isEditing = editingMessageId === message.id
            return (
              <Message from="user" data-message-id={message.id} key={message.id}>
                <div className="flex max-w-[88%] flex-col items-end">
                  {isEditing ? (
                    <div className="w-full min-w-[240px] rounded-2xl border border-primary/40 bg-card p-2.5 shadow-sm">
                      <textarea
                        value={editingDraft}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        rows={3}
                        autoFocus
                        aria-label={t('Editar mensaje', 'Edit message')}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setEditingMessageId(null)
                            setEditingDraft('')
                          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault()
                            void resendFromUserMessage(messageIndex, editingDraft)
                          }
                        }}
                        className="w-full resize-none rounded-lg border border-border bg-input px-2.5 py-1.5 text-[12px] leading-relaxed text-foreground outline-none focus:border-primary"
                      />
                      <div className="mt-2 flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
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
                          size="xs"
                          disabled={requesting || !selected || !editingDraft.trim()}
                          onClick={() => void resendFromUserMessage(messageIndex, editingDraft)}
                          className="gap-1"
                        >
                          <Send size={10} />
                          {t('Guardar y enviar', 'Save & send')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <MessageContent from="user" className="max-w-full">
                        <div className="assistant-markdown">{renderAssistantText(message.content, false)}</div>
                      </MessageContent>
                      <MessageActions className="mt-1 justify-end">
                        <MessageAction
                          tooltip={t('Editar mensaje', 'Edit message')}
                          disabled={requesting}
                          onClick={() => {
                            setEditingMessageId(message.id)
                            setEditingDraft(message.content)
                          }}
                        >
                          <Pencil size={11} />
                          <span>{t('Editar', 'Edit')}</span>
                        </MessageAction>
                        <MessageAction
                          tooltip={t('Reenviar mensaje', 'Resend message')}
                          disabled={requesting || !selected}
                          onClick={() => void resendFromUserMessage(messageIndex)}
                        >
                          <RotateCcw size={11} />
                          <span>{t('Reenviar', 'Resend')}</span>
                        </MessageAction>
                        <MessageAction
                          tooltip={t('Copiar mensaje', 'Copy message')}
                          onClick={() => copyMessage(message.id, message.content)}
                        >
                          {copiedMessageId === message.id ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                          <span>{copiedMessageId === message.id ? t('Copiado', 'Copied') : t('Copiar', 'Copy')}</span>
                        </MessageAction>
                      </MessageActions>
                    </>
                  )}
                </div>
              </Message>
            )
          }

          return (
            <Message from={message.role} data-message-id={message.id} key={message.id}>
              {message.role === 'assistant' && (
                <MessageAvatar>
                  <IconNleAssistant size={12} />
                </MessageAvatar>
              )}
              <MessageContent from={message.role}>
                {visibleText.length > 0 && (
                  <div className="assistant-markdown">{renderAssistantText(message.content, hasStructuredPayload)}</div>
                )}
                {guide && (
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
                {message.role === 'assistant' && (
                  <MessageActions>
                    <MessageAction
                      tooltip={t('Copiar respuesta', 'Copy response')}
                      onClick={() => copyMessage(message.id, visibleText || message.content)}
                    >
                      {copiedMessageId === message.id ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                      <span>{copiedMessageId === message.id ? t('Copiado', 'Copied') : t('Copiar', 'Copy')}</span>
                    </MessageAction>
                    {isLatestAssistant && (
                      <MessageAction
                        tooltip={t('Regenerar respuesta', 'Regenerate response')}
                        disabled={requesting || !selected}
                        onClick={() => void regenerateLast()}
                      >
                        <RotateCcw size={11} />
                        <span>{t('Reintentar', 'Retry')}</span>
                      </MessageAction>
                    )}
                  </MessageActions>
                )}
              </MessageContent>
            </Message>
          )
        })}
        {requesting && (
          <AssistantThinkingCard
            mode={mode === 'create' ? 'create' : 'edit'}
            phase={streamPhase}
            phaseDetail={streamPhaseDetail}
            reasoning={streamReasoning}
            streamingText={streamText}
            onStop={stopCurrentRequest}
          />
        )}
        {error && <p className="assistant-chat-error" role="alert">{error}</p>}
      </>}
    </div>
    {mode !== 'audio' && mode !== 'video' && showLatestButton && <button type="button" className="assistant-jump-latest" onClick={jumpToLatest}><ArrowDown size={13} /> {t('Ir a la respuesta', 'Jump to latest')}</button>}
    {mode !== 'audio' && mode !== 'video' && (
      <PromptInput
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <PromptInputHeader>
          <ModelSelector
            value={selectedKeyValue}
            onValueChange={selectModel}
            options={options.map(({ key, profile, model }) => ({
              value: key,
              label: `${profile.name} · ${model.name}`,
              icon: <ProviderLogo kind={profile.kind} size={13} />,
            }))}
            placeholder={t('Seleccionar modelo', 'Select a model')}
            ariaLabel={t('Modelo de texto', 'Text model')}
            className="flex-1"
          />
          <ModelSelector
            value={depth}
            onValueChange={(value) => selectDepth(value as AnalysisDepth)}
            options={[
              { value: 'concise', label: t('Breve', 'Concise') },
              { value: 'balanced', label: t('Equilibrada', 'Balanced') },
              { value: 'deep', label: t('Profunda', 'Deep') },
            ]}
            placeholder={t('Profundidad', 'Depth')}
            ariaLabel={t('Profundidad de análisis', 'Analysis depth')}
            showIcon={false}
            className="w-[104px] shrink-0"
          />
        </PromptInputHeader>
        <PromptInputTextarea
          aria-label={t('Mensaje para Sparta AI', 'Message for Sparta AI')}
          placeholder={mode === 'create' ? t('Describe el video que quieres planear…', 'Describe the video you want to plan…') : t('Pregunta sobre este proyecto…', 'Ask about this project…')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
        />
        <PromptInputFooter>
          <PromptInputTools>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setMode('video')}
              title={t('Estudio de Video IA (multi-escena)', 'AI Video Studio (multi-scene)')}
              className="h-6 gap-1 rounded-md px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
            >
              <Clapperboard size={12} />
              <span>{t('Video', 'Video')}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setMode('audio')}
              title={t('Estudio de Voz y Audio IA', 'AI Voice & Audio Studio')}
              className="h-6 gap-1 rounded-md px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
            >
              <Mic2 size={12} />
              <span>{t('Audio', 'Audio')}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setTranscriptOpen(true)}
              title={t('Transcripción y limpieza local', 'Local transcript & cleanup')}
              className="h-6 gap-1 rounded-md px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
            >
              <AudioLines size={12} />
              <span>{t('Transcribir', 'Transcript')}</span>
              {transcript.length > 0 && (
                <span className="rounded-full bg-primary/15 px-1 text-[8.5px] font-semibold text-primary">{transcript.length}</span>
              )}
            </Button>
          </PromptInputTools>
          <PromptInputSubmit
            status={requesting ? 'submitted' : 'ready'}
            aria-label={t('Enviar mensaje', 'Send message')}
            title={!selected ? t('Selecciona un modelo de texto', 'Select a text model') : t('Enviar mensaje', 'Send message')}
            disabled={!draft.trim() || !selected}
          />
        </PromptInputFooter>
      </PromptInput>
    )}
    <div className="assistant-disclaimer"><LockKeyhole size={10} /> {mode === 'audio' || mode === 'video' ? t('Generación con API externa o servidor local conectado', 'Generation via connected external API or local server') : t('Las solicitudes se envían al proveedor del modelo seleccionado', 'Requests are sent to the selected model provider')}</div>
  </aside>
}
