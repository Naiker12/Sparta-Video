import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import {
  cancelAIChat,
  streamAIChat,
  type AnalysisDepth,
  type ChatMessage,
} from '../../editor/services/ai-chat'
import type { ProviderProfile } from '../../editor/services/ai-provider-registry'
import type { AgentEvent } from '../events'

export interface StartAgentRunInput {
  runId?: string
  profile: ProviderProfile
  modelId: string
  messages: ChatMessage[]
  projectContext: string
  mode: 'create' | 'edit'
  depth: AnalysisDepth
  signal?: AbortSignal
  onEvent: (event: AgentEvent) => void
}

/**
 * Starts an AI agent run using Tauri v2 `Channel<AgentEvent>` (`run_agent`) in
 * desktop mode, or bridges the web streaming fallback into identical `AgentEvent`s.
 */
export async function startAgentRun(input: StartAgentRunInput): Promise<string> {
  const { runId, profile, modelId, messages, projectContext, mode, depth, signal, onEvent } = input
  const resolvedRunId = runId ?? `run-${crypto.randomUUID()}`

  if (isTauri()) {
    const channel = new Channel<AgentEvent>()
    channel.onmessage = onEvent

    const onAbort = () => {
      void cancelAIChat(resolvedRunId)
    }
    if (signal) {
      if (signal.aborted) {
        void cancelAIChat(resolvedRunId)
        throw new Error('Se canceló la operación.')
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }

    try {
      return await invoke<string>('run_agent', {
        request: {
          requestId: resolvedRunId,
          profileId: profile.id,
          kind: profile.kind,
          baseUrl: profile.baseUrl,
          modelId,
          messages,
          projectContext,
          mode,
          depth,
        },
        onEvent: channel,
      })
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  // Web mode fallback: translates real streamAIChat lifecycle events into AgentEvent
  let usage = { input_tokens: 0, output_tokens: 0, ms_to_first_token: 0 }
  let toolSeq = 0
  return streamAIChat({
    requestId: resolvedRunId,
    profile,
    modelId,
    messages,
    projectContext,
    mode,
    depth,
    signal,
    onEvent: (ev) => {
      switch (ev.type) {
        case 'started':
          onEvent({ type: 'run_started', run_id: resolvedRunId })
          break
        case 'phase':
          onEvent({ type: 'phase', run_id: resolvedRunId, phase: ev.phase, detail: ev.detail })
          break
        case 'reasoning':
          onEvent({ type: 'reasoning_delta', run_id: resolvedRunId, text: ev.text })
          break
        case 'text':
          onEvent({ type: 'text_delta', run_id: resolvedRunId, text: ev.delta })
          break
        case 'toolCall': {
          const callId = `${resolvedRunId}-tool-${toolSeq++}`
          onEvent({ type: 'tool_started', run_id: resolvedRunId, call_id: callId, name: ev.name })
          onEvent({
            type: 'tool_finished',
            run_id: resolvedRunId,
            call_id: callId,
            name: ev.name,
            ok: true,
            arguments: ev.arguments,
          })
          break
        }
        case 'usage':
          usage = {
            input_tokens: ev.inputTokens,
            output_tokens: ev.outputTokens,
            ms_to_first_token: ev.msToFirstToken,
          }
          break
        case 'done':
          onEvent({
            type: 'run_finished',
            run_id: resolvedRunId,
            finish_reason: ev.finishReason,
            usage,
          })
          break
        case 'error':
          onEvent({
            type: 'run_failed',
            run_id: resolvedRunId,
            code: ev.code,
            error: ev.message,
          })
          break
      }
    },
  })
}
