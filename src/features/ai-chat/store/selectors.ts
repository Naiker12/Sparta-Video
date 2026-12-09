import type { AIChatStoreState } from './chat.store'
import type { ChatMessageModel } from '../types'

export const selectMessageIds = (state: AIChatStoreState): string[] => state.messageIds

export const selectActiveRun = (state: AIChatStoreState) => state.activeRun

export const selectMessageById =
  (id: string) =>
  (state: AIChatStoreState): ChatMessageModel | undefined =>
    state.messagesById[id]

export const selectIsStreaming = (state: AIChatStoreState): boolean => state.activeRun !== null
