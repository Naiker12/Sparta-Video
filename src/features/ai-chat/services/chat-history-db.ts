import type { ChatEntry } from '../../editor/services/ai-chat-threads'

const DB_NAME = 'sparta-ai-chat-v1'
const DB_VERSION = 1
const MESSAGES_STORE = 'thread_messages'

export const CHAT_MEMORY_WINDOW = 50

interface StoredMessageRecord {
  key: string
  projectKey: string
  threadId: string
  seq: number
  entry: ChatEntry
}

export interface ChatHistoryPage {
  messages: ChatEntry[]
  hasMore: boolean
  oldestSeq: number
  totalCount: number
}

function openChatDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(MESSAGES_STORE)) {
          const store = db.createObjectStore(MESSAGES_STORE, { keyPath: 'key' })
          store.createIndex('by_thread_seq', ['threadId', 'seq'], { unique: true })
          store.createIndex('by_thread', 'threadId', { unique: false })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/**
 * Persists a thread's messages (all lightweight reference-only parts) into IndexedDB
 * so long chats (500+ messages) stay resumable without hitting localStorage limits.
 */
export async function saveThreadMessagesToDb(
  projectKey: string,
  threadId: string,
  messages: ChatEntry[],
  startSeq = 0,
): Promise<boolean> {
  const db = await openChatDb()
  if (!db) return false

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MESSAGES_STORE, 'readwrite')
      const store = tx.objectStore(MESSAGES_STORE)
      messages.forEach((entry, idx) => {
        const seq = startSeq + idx
        const record: StoredMessageRecord = {
          key: `${threadId}:${seq}`,
          projectKey,
          threadId,
          seq,
          entry,
        }
        store.put(record)
      })
      tx.oncomplete = () => {
        db.close()
        resolve(true)
      }
      tx.onerror = () => {
        db.close()
        resolve(false)
      }
    } catch {
      db.close()
      resolve(false)
    }
  })
}

/**
 * Loads a page of up to `limit` (default 50) messages for `threadId`.
 * When `beforeSeq` is omitted, loads the latest `limit` messages.
 */
export async function loadThreadMessagesPage(
  threadId: string,
  options?: { beforeSeq?: number; limit?: number },
): Promise<ChatHistoryPage> {
  const limit = options?.limit ?? CHAT_MEMORY_WINDOW
  const db = await openChatDb()
  if (!db) {
    return { messages: [], hasMore: false, oldestSeq: 0, totalCount: 0 }
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MESSAGES_STORE, 'readonly')
      const index = tx.objectStore(MESSAGES_STORE).index('by_thread_seq')
      const upperSeq = options?.beforeSeq !== undefined ? options.beforeSeq - 1 : Number.MAX_SAFE_INTEGER
      const range = IDBKeyRange.bound([threadId, 0], [threadId, Math.max(0, upperSeq)])

      const countReq = tx.objectStore(MESSAGES_STORE).index('by_thread').count(IDBKeyRange.only(threadId))
      let totalCount = 0
      countReq.onsuccess = () => {
        totalCount = countReq.result
      }

      const collected: StoredMessageRecord[] = []
      const cursorReq = index.openCursor(range, 'prev')
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result
        if (!cursor) return
        if (collected.length < limit) {
          collected.push(cursor.value as StoredMessageRecord)
          cursor.continue()
        }
      }

      tx.oncomplete = () => {
        db.close()
        collected.reverse()
        const oldestSeq = collected.length > 0 ? collected[0].seq : 0
        resolve({
          messages: collected.map((r) => r.entry),
          hasMore: oldestSeq > 0,
          oldestSeq,
          totalCount,
        })
      }
      tx.onerror = () => {
        db.close()
        resolve({ messages: [], hasMore: false, oldestSeq: 0, totalCount: 0 })
      }
    } catch {
      db.close()
      resolve({ messages: [], hasMore: false, oldestSeq: 0, totalCount: 0 })
    }
  })
}

export async function deleteThreadFromDb(threadId: string): Promise<void> {
  const db = await openChatDb()
  if (!db) return

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MESSAGES_STORE, 'readwrite')
      const index = tx.objectStore(MESSAGES_STORE).index('by_thread')
      const cursorReq = index.openCursor(IDBKeyRange.only(threadId))
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result
        if (!cursor) return
        cursor.delete()
        cursor.continue()
      }
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        resolve()
      }
    } catch {
      db.close()
      resolve()
    }
  })
}
