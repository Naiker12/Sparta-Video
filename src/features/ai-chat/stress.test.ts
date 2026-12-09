import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAIChatStore } from './store/chat.store'
import {
  CHAT_MEMORY_WINDOW,
  deleteThreadFromDb,
  loadThreadMessagesPage,
  saveThreadMessagesToDb,
} from './services/chat-history-db'
import { guideToScriptPart } from './services/chat-production'
import { getActiveChatAudioId } from './services/audio-player'
import type { ChatEntry } from '../editor/services/ai-chat-threads'

describe('AI Chat stress & resumability verification', () => {
  beforeEach(() => {
    useAIChatStore.getState().resetForProject('stress-proj')
  })

  it('handles 30 scenes with images, audio, and timeline diff within strict memory budgets and 10 open/close cycles', () => {
    for (let cycle = 0; cycle < 10; cycle += 1) {
      const store = useAIChatStore.getState()
      const runId = `stress-run-${cycle}`
      const msgId = `stress-msg-${cycle}`
      store.startRun(runId, msgId)

      for (let s = 0; s < 30; s += 1) {
        store.dispatchAgentEvent({ type: 'image_started', run_id: runId, scene_id: `scene-${s}` })
        store.dispatchAgentEvent({
          type: 'image_ready',
          run_id: runId,
          scene_id: `scene-${s}`,
          asset_id: `asset-${s}`,
          thumb_path: `cache/thumbs/hash_${s}_256.jpg`,
          w: 1080,
          h: 1920,
        })
      }

      store.dispatchAgentEvent({
        type: 'audio_ready',
        run_id: runId,
        asset_id: `voice-${cycle}`,
        duration_ms: 45_000,
        waveform_path: `cache/waves/voice_${cycle}.bin`,
      })

      store.dispatchAgentEvent({
        type: 'timeline_diff',
        run_id: runId,
        checkpoint_id: `cp-${cycle}`,
        added: 31,
        removed: 0,
        changed: 0,
      })

      store.dispatchAgentEvent({
        type: 'run_finished',
        run_id: runId,
        finish_reason: 'stop',
        usage: { input_tokens: 400, output_tokens: 180, ms_to_first_token: 220 },
      })

      const msg = useAIChatStore.getState().messagesById[msgId]
      expect(msg).toBeDefined()
      const bytes = new TextEncoder().encode(JSON.stringify(msg)).length
      expect(bytes).toBeLessThan(12 * 1024)

      // Simulate closing/switching project
      useAIChatStore.getState().resetForProject(`stress-proj-${cycle + 1}`)
    }

    const finalState = useAIChatStore.getState()
    expect(finalState.activeRun).toBeNull()
    expect(finalState.messageIds).toHaveLength(0)
    expect(Object.keys(finalState.messagesById)).toHaveLength(0)
    expect(getActiveChatAudioId()).toBeNull()
  })

  it('persists 120 messages in IndexedDB and paginates in 50-message windows', async () => {
    const threadId = `thread-${crypto.randomUUID()}`
    const entries: ChatEntry[] = Array.from({ length: 120 }, (_, i) => ({
      id: `m-${i}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `Mensaje #${i}`,
      parts: [{ id: `m-${i}:text`, type: 'text', text: `Mensaje #${i}` }],
    }))

    const saved = await saveThreadMessagesToDb('proj-1', threadId, entries)
    expect(saved).toBe(true)

    const page1 = await loadThreadMessagesPage(threadId, { limit: CHAT_MEMORY_WINDOW })
    expect(page1.totalCount).toBe(120)
    expect(page1.messages).toHaveLength(50)
    expect(page1.messages[0].id).toBe('m-70')
    expect(page1.messages[49].id).toBe('m-119')
    expect(page1.hasMore).toBe(true)

    const page2 = await loadThreadMessagesPage(threadId, {
      beforeSeq: page1.oldestSeq,
      limit: CHAT_MEMORY_WINDOW,
    })
    expect(page2.messages).toHaveLength(50)
    expect(page2.messages[0].id).toBe('m-20')
    expect(page2.messages[49].id).toBe('m-69')
    expect(page2.hasMore).toBe(true)

    const page3 = await loadThreadMessagesPage(threadId, {
      beforeSeq: page2.oldestSeq,
      limit: CHAT_MEMORY_WINDOW,
    })
    expect(page3.messages).toHaveLength(20)
    expect(page3.messages[0].id).toBe('m-0')
    expect(page3.messages[19].id).toBe('m-19')
    expect(page3.hasMore).toBe(false)

    await deleteThreadFromDb(threadId)
    const afterDelete = await loadThreadMessagesPage(threadId)
    expect(afterDelete.totalCount).toBe(0)
    expect(afterDelete.messages).toHaveLength(0)
  })

  it('converts an AIVideoGuide into an editable ScriptPartData with typed scenes', () => {
    const part = guideToScriptPart({
      objective: 'Reel sobre edición rápida',
      format: '9:16 · 15s',
      hook: 'Edita 3x más rápido hoy',
      scenes: [
        { timeRange: '0-5s', title: 'Hook', visual: 'Corte dinámico', audioOrText: 'Edita más rápido.' },
        { timeRange: '5-15s', title: 'Demo', visual: 'Timeline en acción', audioOrText: 'Usa atajos y IA.' },
      ],
      checklist: ['Revisar audio'],
    })

    expect(part.type).toBe('script')
    expect(part.scenes).toHaveLength(2)
    expect(part.scenes[0].title).toBe('Hook')
    expect(part.scenes[1].narration).toBe('Usa atajos y IA.')
  })
})
