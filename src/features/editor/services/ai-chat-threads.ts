import type { ChatMessage } from './ai-chat'
import type { MessagePart } from '../../ai-chat/types'

export interface ChatUsageMetrics {
  inputTokens: number
  outputTokens: number
  msToFirstToken: number
}

export interface ChatToolCallRecord {
  name: string
  arguments: unknown
}

export type ChatEntry = ChatMessage & {
  id: string
  parts?: MessagePart[]
  reasoning?: string
  usage?: ChatUsageMetrics
  elapsedSeconds?: number
  toolCalls?: ChatToolCallRecord[]
}

export interface ChatThread {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ChatEntry[]
}

const HISTORY_LIMIT = 40
const MAX_THREADS = 30

const threadsKey = (projectId?: string, projectName?: string) => {
  if (projectId) return `sparta-ai-threads:id:${projectId}`
  return `sparta-ai-threads:${encodeURIComponent(projectName || 'default')}`
}

const legacyHistoryKey = (projectId?: string, projectName?: string) => {
  if (projectId) return `sparta-ai-chat:id:${projectId}`
  return `sparta-ai-chat:${encodeURIComponent(projectName || 'default')}`
}

export function deriveThreadTitle(messages: ChatEntry[], fallback = 'Nuevo chat'): string {
  const firstUser = messages.find((m) => m.role === 'user')?.content.trim()
  if (!firstUser) return fallback
  const singleLine = firstUser.replace(/\s+/g, ' ')
  const clean = singleLine.length > 42 ? `${singleLine.slice(0, 42).trimEnd()}…` : singleLine
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

export function createEmptyThread(title = 'Nuevo chat'): ChatThread {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  }
}

function sanitizeEntries(raw: unknown): ChatEntry[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (item): item is ChatEntry =>
        Boolean(
          item &&
            typeof item === 'object' &&
            ['user', 'assistant'].includes((item as ChatEntry).role) &&
            typeof (item as ChatEntry).content === 'string' &&
            typeof (item as ChatEntry).id === 'string',
        ),
    )
    .slice(-HISTORY_LIMIT)
}

export function readChatThreads(projectId?: string, projectName?: string): ChatThread[] {
  try {
    const key = threadsKey(projectId, projectName)
    const raw = window.localStorage.getItem(key)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const valid = parsed
          .filter(
            (item): item is ChatThread =>
              Boolean(
                item &&
                  typeof item === 'object' &&
                  typeof (item as ChatThread).id === 'string' &&
                  typeof (item as ChatThread).title === 'string' &&
                  Array.isArray((item as ChatThread).messages),
              ),
          )
          .map((thread) => ({
            ...thread,
            messages: sanitizeEntries(thread.messages),
          }))
          .filter((thread) => thread.messages.length > 0)
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
          .slice(0, MAX_THREADS)
        return valid.length > 0 ? valid : [createEmptyThread()]
      }
    }

    // One-time migration from legacy single-chat history (only when new key does not exist yet)
    const legacyKeyById = legacyHistoryKey(projectId, projectName)
    const legacyKeyByName = projectId && projectName ? legacyHistoryKey(undefined, projectName) : null
    const legacyRaw =
      window.localStorage.getItem(legacyKeyById) ||
      (legacyKeyByName ? window.localStorage.getItem(legacyKeyByName) : null)
    if (legacyRaw) {
      const entries = sanitizeEntries(JSON.parse(legacyRaw))
      if (entries.length > 0) {
        const now = new Date().toISOString()
        const migrated: ChatThread = {
          id: crypto.randomUUID(),
          title: deriveThreadTitle(entries),
          createdAt: now,
          updatedAt: now,
          messages: entries,
        }
        writeChatThreads([migrated], projectId, projectName)
        return [migrated]
      }
    }
  } catch {
    /* fallback to fresh thread */
  }
  return [createEmptyThread()]
}

export function writeChatThreads(threads: ChatThread[], projectId?: string, projectName?: string): boolean {
  try {
    const bounded = threads
      .filter((thread) => thread.messages.length > 0)
      .slice(0, MAX_THREADS)
      .map((thread) => ({ ...thread, messages: thread.messages.slice(-HISTORY_LIMIT) }))
    window.localStorage.setItem(threadsKey(projectId, projectName), JSON.stringify(bounded))
    // Clear legacy single-chat keys so deleted chats can never resurrect
    window.localStorage.removeItem(legacyHistoryKey(projectId, projectName))
    if (projectId && projectName) {
      window.localStorage.removeItem(legacyHistoryKey(undefined, projectName))
    }
    return true
  } catch {
    return false
  }
}
