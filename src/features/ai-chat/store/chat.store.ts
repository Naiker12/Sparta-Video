import { create } from 'zustand'
import type { AgentEvent, ChatPhase } from '../events'
import type {
  ChatMessageModel,
  ExportPartData,
  ImageBatchPartData,
  MessagePart,
  ReasoningPartData,
  TextPartData,
  ToolPartData,
} from '../types'

export interface ActiveRunState {
  runId: string
  messageId: string
  startedAtMs: number
  phase: ChatPhase
  phaseDetail?: string
}

export interface AIChatStoreState {
  projectKey: string
  messageIds: string[]
  messagesById: Record<string, ChatMessageModel>
  activeRun: ActiveRunState | null
  activeExport: ExportPartData | null
  cancelActiveExport: (() => void) | null

  resetForProject: (projectKey: string) => void
  hydrateMessages: (messages: ChatMessageModel[]) => void
  upsertMessage: (message: ChatMessageModel) => void
  startRun: (runId: string, assistantMessageId: string, options?: { skipInitialReasoning?: boolean }) => void
  dispatchAgentEvent: (event: AgentEvent) => void
  finishActiveRun: () => ChatMessageModel | null
  setExportProgress: (part: ExportPartData | null, cancelFn?: (() => void) | null) => void
}

function updateMessageParts(
  parts: MessagePart[],
  updater: (parts: MessagePart[]) => MessagePart[],
): MessagePart[] {
  return updater(parts)
}

function appendOrCreateReasoning(
  parts: MessagePart[],
  messageId: string,
  updater: (part: ReasoningPartData) => ReasoningPartData,
): MessagePart[] {
  const idx = parts.findIndex((p) => p.type === 'reasoning')
  if (idx >= 0) {
    const existing = parts[idx] as ReasoningPartData
    const next = [...parts]
    next[idx] = updater(existing)
    return next
  }
  const created = updater({
    id: `${messageId}:reasoning`,
    type: 'reasoning',
    text: '',
    phases: [],
    isStreaming: true,
  })
  return [created, ...parts]
}

function appendOrCreateText(parts: MessagePart[], messageId: string, delta: string): MessagePart[] {
  if (!delta) return parts
  const lastIdx = parts.length - 1
  if (lastIdx >= 0 && parts[lastIdx].type === 'text') {
    const existing = parts[lastIdx] as TextPartData
    const next = [...parts]
    next[lastIdx] = { ...existing, text: existing.text + delta }
    return next
  }
  return [
    ...parts,
    {
      id: `${messageId}:text:${parts.length}`,
      type: 'text',
      text: delta,
    },
  ]
}

function upsertToolPart(
  parts: MessagePart[],
  messageId: string,
  callId: string,
  updater: (existing: ToolPartData | null) => ToolPartData,
): MessagePart[] {
  const idx = parts.findIndex((p) => p.type === 'tool' && p.callId === callId)
  if (idx >= 0) {
    const next = [...parts]
    next[idx] = updater(parts[idx] as ToolPartData)
    return next
  }
  return [
    ...parts,
    updater({
      id: `${messageId}:tool:${callId}`,
      type: 'tool',
      callId,
      name: '',
      status: 'running',
    }),
  ]
}

function upsertImageBatchPart(
  parts: MessagePart[],
  messageId: string,
  updater: (part: ImageBatchPartData) => ImageBatchPartData,
): MessagePart[] {
  const idx = parts.findIndex((p) => p.type === 'image_batch')
  if (idx >= 0) {
    const next = [...parts]
    next[idx] = updater(parts[idx] as ImageBatchPartData)
    return next
  }
  return [
    ...parts,
    updater({
      id: `${messageId}:images`,
      type: 'image_batch',
      items: [],
    }),
  ]
}

export const useAIChatStore = create<AIChatStoreState>((set, get) => ({
  projectKey: '',
  messageIds: [],
  messagesById: {},
  activeRun: null,
  activeExport: null,
  cancelActiveExport: null,

  resetForProject: (projectKey) =>
    set({
      projectKey,
      messageIds: [],
      messagesById: {},
      activeRun: null,
      activeExport: null,
      cancelActiveExport: null,
    }),

  hydrateMessages: (messages) => {
    const byId: Record<string, ChatMessageModel> = {}
    const ids: string[] = []
    for (const msg of messages) {
      byId[msg.id] = msg
      ids.push(msg.id)
    }
    set({ messageIds: ids, messagesById: byId, activeRun: null })
  },

  upsertMessage: (message) =>
    set((state) => {
      const exists = Boolean(state.messagesById[message.id])
      return {
        messageIds: exists ? state.messageIds : [...state.messageIds, message.id],
        messagesById: {
          ...state.messagesById,
          [message.id]: message,
        },
      }
    }),

  startRun: (runId, assistantMessageId, options) =>
    set((state) => {
      const placeholder: ChatMessageModel = {
        id: assistantMessageId,
        role: 'assistant',
        runId,
        streaming: true,
        parts: options?.skipInitialReasoning
          ? []
          : [
              {
                id: `${assistantMessageId}:reasoning`,
                type: 'reasoning',
                text: '',
                phases: [{ phase: 'readingContext' }],
                isStreaming: true,
              },
            ],
      }
      const exists = Boolean(state.messagesById[assistantMessageId])
      return {
        activeRun: {
          runId,
          messageId: assistantMessageId,
          startedAtMs: performance.now(),
          phase: 'readingContext',
        },
        messageIds: exists ? state.messageIds : [...state.messageIds, assistantMessageId],
        messagesById: {
          ...state.messagesById,
          [assistantMessageId]: placeholder,
        },
      }
    }),

  dispatchAgentEvent: (event) =>
    set((state) => {
      const run = state.activeRun
      if (!run || run.runId !== event.run_id) return state
      const msg = state.messagesById[run.messageId]
      if (!msg) return state

      let nextRun: ActiveRunState | null = run
      let nextMsg: ChatMessageModel = msg

      switch (event.type) {
        case 'run_started':
          break

        case 'production_progress': {
          const part = { id: `${msg.id}:production`, type: 'production' as const, stages: event.stages, finished: event.finished }
          const parts = msg.parts.some((entry) => entry.id === part.id)
            ? msg.parts.map((entry) => entry.id === part.id ? part : entry)
            : [part, ...msg.parts]
          nextMsg = { ...msg, parts }
          break
        }

        case 'phase': {
          nextRun = {
            ...run,
            phase: event.phase,
            phaseDetail: event.detail ?? undefined,
          }
          nextMsg = {
            ...msg,
            parts: appendOrCreateReasoning(msg.parts, msg.id, (part) => {
              const phases = [...part.phases]
              const existingIdx = phases.findIndex((p) => p.phase === event.phase)
              const entry = { phase: event.phase, detail: event.detail ?? undefined }
              if (existingIdx >= 0) phases[existingIdx] = entry
              else phases.push(entry)
              return { ...part, phases, isStreaming: true }
            }),
          }
          break
        }

        case 'reasoning_delta': {
          nextMsg = {
            ...msg,
            parts: appendOrCreateReasoning(msg.parts, msg.id, (part) => ({
              ...part,
              text: part.text + event.text,
              isStreaming: true,
            })),
          }
          break
        }

        case 'text_delta': {
          nextMsg = {
            ...msg,
            parts: appendOrCreateText(msg.parts, msg.id, event.text),
          }
          break
        }

        case 'tool_started': {
          nextMsg = {
            ...msg,
            parts: upsertToolPart(msg.parts, msg.id, event.call_id, (existing) => ({
              id: existing?.id ?? `${msg.id}:tool:${event.call_id}`,
              type: 'tool',
              callId: event.call_id,
              name: event.name,
              status: 'running',
              progress: existing?.progress,
              arguments: existing?.arguments,
            })),
          }
          break
        }

        case 'tool_progress': {
          nextMsg = {
            ...msg,
            parts: upsertToolPart(msg.parts, msg.id, event.call_id, (existing) => ({
              id: existing?.id ?? `${msg.id}:tool:${event.call_id}`,
              type: 'tool',
              callId: event.call_id,
              name: existing?.name ?? 'tool',
              status: 'running',
              progress: event.pct,
              arguments: existing?.arguments,
            })),
          }
          break
        }

        case 'tool_finished': {
          nextMsg = {
            ...msg,
            parts: upsertToolPart(msg.parts, msg.id, event.call_id, (existing) => ({
              id: existing?.id ?? `${msg.id}:tool:${event.call_id}`,
              type: 'tool',
              callId: event.call_id,
              name: event.name || existing?.name || 'tool',
              status: event.ok ? 'completed' : 'error',
              progress: event.ok ? 100 : existing?.progress,
              arguments: event.arguments ?? existing?.arguments,
            })),
          }
          break
        }

        case 'script_ready': {
          nextMsg = {
            ...msg,
            parts: [
              ...msg.parts,
              {
                id: `${msg.id}:script:${event.script_id}`,
                type: 'script',
                scriptId: event.script_id,
                scenes: event.scenes,
              },
            ],
          }
          break
        }

        case 'image_started': {
          nextMsg = {
            ...msg,
            parts: upsertImageBatchPart(msg.parts, msg.id, (batch) => {
              const items = [...batch.items]
              const idx = items.findIndex((i) => i.sceneId === event.scene_id)
              const nextItem = {
                sceneId: event.scene_id,
                label: event.label ?? items[idx]?.label,
                status: 'pending' as const,
                w: event.w ?? items[idx]?.w,
                h: event.h ?? items[idx]?.h,
              }
              if (idx >= 0) items[idx] = nextItem
              else items.push(nextItem)
              return { ...batch, items }
            }),
          }
          break
        }

        case 'image_ready': {
          nextMsg = {
            ...msg,
            parts: upsertImageBatchPart(msg.parts, msg.id, (batch) => {
              const items = [...batch.items]
              const idx = items.findIndex((i) => i.sceneId === event.scene_id)
              const nextItem = {
                sceneId: event.scene_id,
                label: items[idx]?.label,
                status: 'ready' as const,
                assetId: event.asset_id,
                thumbPath: event.thumb_path,
                w: event.w,
                h: event.h,
              }
              if (idx >= 0) items[idx] = nextItem
              else items.push(nextItem)
              return { ...batch, items }
            }),
          }
          break
        }

        case 'image_failed': {
          nextMsg = {
            ...msg,
            parts: upsertImageBatchPart(msg.parts, msg.id, (batch) => {
              const items = [...batch.items]
              const idx = items.findIndex((i) => i.sceneId === event.scene_id)
              const nextItem = {
                sceneId: event.scene_id,
                label: items[idx]?.label,
                status: event.skipped ? 'skipped' as const : 'error' as const,
                error: event.error,
                w: items[idx]?.w,
                h: items[idx]?.h,
              }
              if (idx >= 0) items[idx] = nextItem
              else items.push(nextItem)
              return { ...batch, items }
            }),
          }
          break
        }

        case 'audio_ready': {
          nextMsg = {
            ...msg,
            parts: [
              ...msg.parts,
              {
                id: `${msg.id}:audio:${event.asset_id}`,
                type: 'audio',
                assetId: event.asset_id,
                durationMs: event.duration_ms,
                waveformPath: event.waveform_path,
                peaks: event.peaks,
                label: event.label,
              },
            ],
          }
          break
        }

        case 'timeline_diff': {
          nextMsg = {
            ...msg,
            parts: [
              ...msg.parts,
              {
                id: `${msg.id}:diff:${event.checkpoint_id}`,
                type: 'timeline_diff',
                checkpointId: event.checkpoint_id,
                added: event.added,
                removed: event.removed,
                changed: event.changed,
              },
            ],
          }
          break
        }

        case 'needs_approval': {
          nextMsg = {
            ...msg,
            parts: [
              ...msg.parts,
              {
                id: `${msg.id}:confirm:${event.call_id}`,
                type: 'confirmation',
                callId: event.call_id,
                summary: event.summary,
              },
            ],
          }
          break
        }

        case 'run_finished': {
          const elapsedSeconds = Math.max(
            0.1,
            Math.round(((performance.now() - run.startedAtMs) / 1000) * 10) / 10,
          )
          const cleanedParts = updateMessageParts(msg.parts, (parts) =>
            parts
              .map((part) =>
                part.type === 'reasoning'
                  ? { ...part, isStreaming: false, elapsedSeconds, usage: event.usage }
                  : part,
              )
              .filter((part) => !(part.type === 'reasoning' && part.text.trim().length === 0 && part.phases.length === 0)),
          )
          nextMsg = {
            ...msg,
            streaming: false,
            elapsedSeconds,
            usage: event.usage,
            parts: cleanedParts,
          }
          nextRun = null
          break
        }

        case 'run_failed': {
          const elapsedSeconds = Math.max(
            0.1,
            Math.round(((performance.now() - run.startedAtMs) / 1000) * 10) / 10,
          )
          const cleanedParts = msg.parts
            .map((part) =>
              part.type === 'reasoning' ? { ...part, isStreaming: false, elapsedSeconds } : part,
            )
            .filter((part) => !(part.type === 'reasoning' && part.text.trim().length === 0 && part.phases.length === 0))
          cleanedParts.push({
            id: `${msg.id}:error:${event.code}`,
            type: 'error',
            code: event.code,
            message: event.error,
          })
          nextMsg = {
            ...msg,
            streaming: false,
            elapsedSeconds,
            parts: cleanedParts,
          }
          nextRun = null
          break
        }
      }

      return {
        activeRun: nextRun,
        messagesById: {
          ...state.messagesById,
          [msg.id]: nextMsg,
        },
      }
    }),

  finishActiveRun: () => {
    const { activeRun, messagesById } = get()
    if (!activeRun) return null
    const msg = messagesById[activeRun.messageId] ?? null
    set({ activeRun: null })
    return msg
  },

  setExportProgress: (part, cancelFn) =>
    set((state) => ({
      activeExport: part,
      cancelActiveExport: cancelFn !== undefined ? cancelFn : part?.status === 'running' ? state.cancelActiveExport : null,
    })),
}))
