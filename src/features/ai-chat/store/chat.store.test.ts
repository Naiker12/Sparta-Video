import { beforeEach, describe, expect, it } from 'vitest'
import { useAIChatStore } from './chat.store'
import { chatEntryToMessage, messageToChatEntry } from '../types'
import { createEmptyThread, readChatThreads, writeChatThreads } from '../../editor/services/ai-chat-threads'

describe('useAIChatStore', () => {
  beforeEach(() => {
    useAIChatStore.getState().resetForProject('proj-test')
  })

  it('tracks real streaming phases, reasoning, text, tools, and usage', () => {
    const store = useAIChatStore.getState()
    store.startRun('run-1', 'msg-1')

    store.dispatchAgentEvent({ type: 'run_started', run_id: 'run-1' })
    store.dispatchAgentEvent({ type: 'phase', run_id: 'run-1', phase: 'waitingProvider', detail: 'gpt-5' })
    store.dispatchAgentEvent({ type: 'reasoning_delta', run_id: 'run-1', text: 'Analizando ' })
    store.dispatchAgentEvent({ type: 'reasoning_delta', run_id: 'run-1', text: 'clips.' })
    store.dispatchAgentEvent({ type: 'text_delta', run_id: 'run-1', text: 'Listo ' })
    store.dispatchAgentEvent({ type: 'text_delta', run_id: 'run-1', text: 'el corte.' })
    store.dispatchAgentEvent({
      type: 'tool_started',
      run_id: 'run-1',
      call_id: 'call-1',
      name: 'propose_timeline_edits',
    })
    store.dispatchAgentEvent({
      type: 'tool_progress',
      run_id: 'run-1',
      call_id: 'call-1',
      pct: 50,
    })
    store.dispatchAgentEvent({
      type: 'tool_finished',
      run_id: 'run-1',
      call_id: 'call-1',
      name: 'propose_timeline_edits',
      ok: true,
      arguments: { title: 'Ajuste', operations: [] },
    })
    store.dispatchAgentEvent({
      type: 'run_finished',
      run_id: 'run-1',
      finish_reason: 'stop',
      usage: { input_tokens: 120, output_tokens: 45, ms_to_first_token: 310 },
    })

    const state = useAIChatStore.getState()
    expect(state.activeRun).toBeNull()
    const msg = state.messagesById['msg-1']
    expect(msg).toBeDefined()
    expect(msg.streaming).toBe(false)
    expect(msg.usage).toEqual({ input_tokens: 120, output_tokens: 45, ms_to_first_token: 310 })

    const reasoning = msg.parts.find((p) => p.type === 'reasoning')
    expect(reasoning?.type === 'reasoning' && reasoning.text).toBe('Analizando clips.')
    expect(reasoning?.type === 'reasoning' && reasoning.isStreaming).toBe(false)

    const text = msg.parts.find((p) => p.type === 'text')
    expect(text?.type === 'text' && text.text).toBe('Listo el corte.')

    const tool = msg.parts.find((p) => p.type === 'tool')
    expect(tool?.type === 'tool' && tool.status).toBe('completed')
    expect(tool?.type === 'tool' && tool.name).toBe('propose_timeline_edits')
  })

  it('keeps the latest production stages with the artifacts in saved history', () => {
    const store = useAIChatStore.getState()
    store.startRun('prod-test', 'msg-prod', { skipInitialReasoning: true })
    store.dispatchAgentEvent({
      type: 'production_progress', run_id: 'prod-test', finished: false,
      stages: [{ id: 'images', status: 'running', model: 'Image model' }],
    })
    store.dispatchAgentEvent({
      type: 'image_started', run_id: 'prod-test', scene_id: 'scene-1',
    })
    store.dispatchAgentEvent({
      type: 'image_failed', run_id: 'prod-test', scene_id: 'scene-1', error: 'Quota',
    })
    store.dispatchAgentEvent({
      type: 'image_started', run_id: 'prod-test', scene_id: 'scene-2',
    })
    store.dispatchAgentEvent({
      type: 'image_failed', run_id: 'prod-test', scene_id: 'scene-2', error: 'Not attempted', skipped: true,
    })
    const stages = [
      { id: 'images', status: 'error', model: 'Image model', elapsedMs: 550 },
      { id: 'voice', status: 'cancelled' },
    ] as const
    store.dispatchAgentEvent({
      type: 'production_progress', run_id: 'prod-test', finished: true, stages: [...stages],
    })
    store.dispatchAgentEvent({
      type: 'run_finished', run_id: 'prod-test', finish_reason: 'cancelled',
      usage: { input_tokens: 0, output_tokens: 0, ms_to_first_token: 0 },
    })

    const saved = messageToChatEntry(useAIChatStore.getState().messagesById['msg-prod'])
    const restored = chatEntryToMessage(saved)
    expect(restored.parts.map((part) => part.type)).toEqual(['production', 'image_batch'])
    expect(restored.parts[0]).toMatchObject({ stages, finished: true })
    expect(restored.parts[1]).toMatchObject({
      items: [{ status: 'error' }, { status: 'skipped' }],
    })
  })

  it('keeps a message with 20 image references well under 10 KB', () => {
    const store = useAIChatStore.getState()
    store.startRun('run-img', 'msg-img')
    for (let i = 0; i < 20; i += 1) {
      store.dispatchAgentEvent({ type: 'image_started', run_id: 'run-img', scene_id: `scene-${i}` })
      store.dispatchAgentEvent({
        type: 'image_ready',
        run_id: 'run-img',
        scene_id: `scene-${i}`,
        asset_id: `asset-${i}`,
        thumb_path: `cache/thumbs/hash_${i}_256.jpg`,
        w: 1080,
        h: 1920,
      })
    }
    store.dispatchAgentEvent({
      type: 'run_finished',
      run_id: 'run-img',
      finish_reason: 'stop',
      usage: { input_tokens: 50, output_tokens: 10, ms_to_first_token: 100 },
    })

    const msg = useAIChatStore.getState().messagesById['msg-img']
    const byteSize = new TextEncoder().encode(JSON.stringify(msg)).length
    expect(byteSize).toBeLessThan(10 * 1024)
  })

  it('records an ErrorPart on run_failed', () => {
    const store = useAIChatStore.getState()
    store.startRun('run-err', 'msg-err')
    store.dispatchAgentEvent({
      type: 'run_failed',
      run_id: 'run-err',
      code: 'PROVIDER_ERROR',
      error: 'Rate limit exceeded',
    })

    const msg = useAIChatStore.getState().messagesById['msg-err']
    const errPart = msg.parts.find((p) => p.type === 'error')
    expect(errPart).toMatchObject({
      type: 'error',
      code: 'PROVIDER_ERROR',
      message: 'Rate limit exceeded',
    })
  })

  it('migrates legacy flat ChatEntry into typed parts and roundtrips cleanly', () => {
    const model = chatEntryToMessage({
      id: 'legacy-1',
      role: 'assistant',
      content: 'Hola mundo',
      reasoning: 'Paso 1',
      toolCalls: [{ name: 'propose_timeline_edits', arguments: { title: 'Test' } }],
      usage: { inputTokens: 10, outputTokens: 20, msToFirstToken: 150 },
      elapsedSeconds: 1.4,
    })

    expect(model.parts.map((p) => p.type)).toEqual(['reasoning', 'text', 'tool'])

    const roundtripped = messageToChatEntry(model)
    expect(roundtripped.content).toBe('Hola mundo')
    expect(roundtripped.reasoning).toBe('Paso 1')
    expect(roundtripped.toolCalls).toHaveLength(1)
    expect(roundtripped.parts).toHaveLength(3)
  })

  it('tracks live ExportCard progress and clears cancel handler on completion', () => {
    const store = useAIChatStore.getState()
    let cancelled = false
    store.setExportProgress(
      { id: 'part:exp-1', type: 'export', jobId: 'exp-1', status: 'running', pct: 25 },
      () => {
        cancelled = true
      },
    )

    expect(useAIChatStore.getState().activeExport?.pct).toBe(25)
    expect(useAIChatStore.getState().cancelActiveExport).not.toBeNull()

    useAIChatStore.getState().cancelActiveExport?.()
    expect(cancelled).toBe(true)

    store.setExportProgress(
      { id: 'part:exp-1', type: 'export', jobId: 'exp-1', status: 'completed', pct: 100, outputPath: 'video.mp4' },
      null,
    )
    expect(useAIChatStore.getState().activeExport?.status).toBe('completed')
    expect(useAIChatStore.getState().cancelActiveExport).toBeNull()
  })

  it('transitions image items to error on image_failed and supports skipInitialReasoning', () => {
    const store = useAIChatStore.getState()
    store.startRun('prod-1', 'msg-prod', { skipInitialReasoning: true })

    expect(useAIChatStore.getState().messagesById['msg-prod'].parts).toHaveLength(0)

    store.dispatchAgentEvent({
      type: 'image_started',
      run_id: 'prod-1',
      scene_id: 's1',
      label: 'Escena 1',
      w: 1080,
      h: 1920,
    })
    store.dispatchAgentEvent({
      type: 'image_failed',
      run_id: 'prod-1',
      scene_id: 's1',
      error: 'Cuota agotada',
    })

    const msg = useAIChatStore.getState().messagesById['msg-prod']
    const batch = msg.parts.find((p) => p.type === 'image_batch')
    expect(batch?.type === 'image_batch' && batch.items[0]).toMatchObject({
      sceneId: 's1',
      label: 'Escena 1',
      w: 1080,
      h: 1920,
      status: 'error',
      error: 'Cuota agotada',
    })
  })

  it('strictly isolates chat threads and store memory between projects even with identical names', () => {
    window.localStorage.clear()
    // Seed a legacy name-keyed chat and a project-A chat under the same default name
    window.localStorage.setItem(
      'sparta-ai-chat:Proyecto%20sin%20t%C3%ADtulo',
      JSON.stringify([{ id: 'legacy-1', role: 'user', content: 'Chat viejo' }]),
    )
    const threadA = {
      ...createEmptyThread('Chat de A'),
      messages: [{ id: 'a-1', role: 'user' as const, content: 'Secreto del proyecto A' }],
    }
    writeChatThreads([threadA], 'proj-A', 'Proyecto sin título')

    // Opening project-B with the exact same name must NOT see project-A or legacy name-keyed chat
    const threadsB = readChatThreads('proj-B', 'Proyecto sin título')
    expect(threadsB).toHaveLength(1)
    expect(threadsB[0].messages).toHaveLength(0)

    // Returning to project-A restores its own persistent chat
    const restoredA = readChatThreads('proj-A', 'Proyecto sin título')
    expect(restoredA[0].messages[0].content).toBe('Secreto del proyecto A')

    // Switching projects clears in-memory chat store completely
    const store = useAIChatStore.getState()
    store.startRun('run-a', 'msg-a')
    expect(useAIChatStore.getState().messageIds).toContain('msg-a')
    store.resetForProject('id:proj-B')
    expect(useAIChatStore.getState().messageIds).toHaveLength(0)
    expect(useAIChatStore.getState().activeRun).toBeNull()
  })
})
