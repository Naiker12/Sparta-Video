import type { AgentUsage, ChatPhase, ProductionStage, SceneSummary } from './events'
import type { ChatEntry, ChatToolCallRecord, ChatUsageMetrics } from '../editor/services/ai-chat-threads'

export interface ReasoningPhaseRecord {
  phase: ChatPhase
  detail?: string
}

export interface TextPartData {
  id: string
  type: 'text'
  text: string
}

export interface ReasoningPartData {
  id: string
  type: 'reasoning'
  text: string
  phases: ReasoningPhaseRecord[]
  isStreaming?: boolean
  elapsedSeconds?: number
  usage?: AgentUsage
}

export interface ToolPartData {
  id: string
  type: 'tool'
  callId: string
  name: string
  status: 'running' | 'completed' | 'error'
  progress?: number
  arguments?: unknown
}

export interface ProductionOptions {
  generateImages: boolean
  generateVoice: boolean
  voiceName: string
  generateSubtitles: boolean
  generateMusic: boolean
}

export interface ScriptPartData {
  id: string
  type: 'script'
  scriptId: string
  scenes: SceneSummary[]
  approved?: boolean
}

export interface ScenePlanPartData {
  id: string
  type: 'scene_plan'
  title: string
  scenes: SceneSummary[]
}

export interface ImageItemRef {
  sceneId: string
  label?: string
  status: 'pending' | 'ready' | 'error' | 'skipped'
  error?: string
  assetId?: string
  thumbPath?: string
  fullPath?: string
  w?: number
  h?: number
}

export interface ImageBatchPartData {
  id: string
  type: 'image_batch'
  items: ImageItemRef[]
  approved?: boolean
}

export interface AudioPartData {
  id: string
  type: 'audio'
  assetId: string
  durationMs: number
  waveformPath: string
  audioPath?: string
  peaks?: number[]
  label?: string
}

export interface TimelineDiffPartData {
  id: string
  type: 'timeline_diff'
  checkpointId: string
  added: number
  removed: number
  changed: number
  undone?: boolean
}

export interface ConfirmationPartData {
  id: string
  type: 'confirmation'
  callId: string
  summary: string
  decision?: 'approved' | 'rejected'
}

export interface QueueTaskRef {
  id: string
  label: string
  status: 'pending' | 'running' | 'done' | 'error'
  pct?: number
}

export interface TaskQueuePartData {
  id: string
  type: 'task_queue'
  title: string
  tasks: QueueTaskRef[]
}

export interface ExportPartData {
  id: string
  type: 'export'
  jobId: string
  status: 'running' | 'completed' | 'cancelled' | 'error'
  pct: number
  outputPath?: string
}

export interface ErrorPartData {
  id: string
  type: 'error'
  code: string
  message: string
  detail?: string
}

export interface ProductionPartData {
  id: string
  type: 'production'
  stages: ProductionStage[]
  finished: boolean
}

export type MessagePart =
  | ProductionPartData
  | TextPartData
  | ReasoningPartData
  | ToolPartData
  | ScriptPartData
  | ScenePlanPartData
  | ImageBatchPartData
  | AudioPartData
  | TimelineDiffPartData
  | ConfirmationPartData
  | TaskQueuePartData
  | ExportPartData
  | ErrorPartData

export type PartType = MessagePart['type']

export interface ChatMessageModel {
  id: string
  role: 'user' | 'assistant'
  parts: MessagePart[]
  runId?: string
  elapsedSeconds?: number
  usage?: AgentUsage
  streaming?: boolean
}

export function toAgentUsage(usage?: ChatUsageMetrics): AgentUsage | undefined {
  if (!usage) return undefined
  return {
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    ms_to_first_token: usage.msToFirstToken,
  }
}

export function toChatUsageMetrics(usage?: AgentUsage): ChatUsageMetrics | undefined {
  if (!usage) return undefined
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    msToFirstToken: usage.ms_to_first_token,
  }
}

/**
 * Converts a persisted `ChatEntry` into a typed `ChatMessageModel`.
 * If `entry.parts` is already present, uses it directly; otherwise migrates
 * legacy flat string `content`, `reasoning`, and `toolCalls` into typed parts.
 */
export function chatEntryToMessage(entry: ChatEntry): ChatMessageModel {
  const usage = toAgentUsage(entry.usage)
  if (Array.isArray(entry.parts) && entry.parts.length > 0) {
    return {
      id: entry.id,
      role: entry.role,
      parts: entry.parts,
      elapsedSeconds: entry.elapsedSeconds,
      usage,
    }
  }

  const parts: MessagePart[] = []
  if (entry.role === 'assistant' && entry.reasoning?.trim()) {
    parts.push({
      id: `${entry.id}:reasoning`,
      type: 'reasoning',
      text: entry.reasoning,
      phases: [],
      elapsedSeconds: entry.elapsedSeconds,
      usage,
    })
  }
  if (entry.content.length > 0) {
    parts.push({
      id: `${entry.id}:text`,
      type: 'text',
      text: entry.content,
    })
  }
  if (entry.role === 'assistant' && entry.toolCalls?.length) {
    entry.toolCalls.forEach((tc, idx) => {
      parts.push({
        id: `${entry.id}:tool:${idx}`,
        type: 'tool',
        callId: `${entry.id}-tool-${idx}`,
        name: tc.name,
        status: 'completed',
        arguments: tc.arguments,
      })
    })
  }

  return {
    id: entry.id,
    role: entry.role,
    parts,
    elapsedSeconds: entry.elapsedSeconds,
    usage,
  }
}

export function extractMessageText(parts: MessagePart[]): string {
  return parts
    .filter((p): p is TextPartData => p.type === 'text')
    .map((p) => p.text)
    .join('\n')
}

export function extractMessageReasoning(parts: MessagePart[]): string {
  return parts
    .filter((p): p is ReasoningPartData => p.type === 'reasoning')
    .map((p) => p.text)
    .join('\n')
    .trim()
}

export function extractMessageToolCalls(parts: MessagePart[]): ChatToolCallRecord[] {
  return parts
    .filter((p): p is ToolPartData => p.type === 'tool' && p.status === 'completed')
    .map((p) => ({ name: p.name, arguments: p.arguments }))
}

/**
 * Serializes a `ChatMessageModel` back into a lightweight `ChatEntry` for persistence.
 * Keeps `content`, `reasoning`, `toolCalls`, and `parts` (all reference-only, no base64).
 */
export function messageToChatEntry(message: ChatMessageModel): ChatEntry {
  const text = extractMessageText(message.parts)
  const reasoning = extractMessageReasoning(message.parts)
  const toolCalls = extractMessageToolCalls(message.parts)
  const usage = toChatUsageMetrics(message.usage)
  const persistedParts = message.parts.map((part) =>
    part.type === 'reasoning' ? { ...part, isStreaming: false } : part,
  )

  return {
    id: message.id,
    role: message.role,
    content: text,
    parts: persistedParts,
    ...(reasoning ? { reasoning } : {}),
    ...(usage ? { usage } : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
    ...(message.elapsedSeconds !== undefined ? { elapsedSeconds: message.elapsedSeconds } : {}),
  }
}
