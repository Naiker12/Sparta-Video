import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import { getSessionKey, type ProviderProfile } from './ai-provider-registry'
import systemBasePrompt from '../../../../shared/prompts/system-base.md?raw'
import modeCreatePrompt from '../../../../shared/prompts/mode-create.md?raw'
import modeEditPrompt from '../../../../shared/prompts/mode-edit.md?raw'
import depthConcisePrompt from '../../../../shared/prompts/depth-concise.md?raw'
import depthBalancedPrompt from '../../../../shared/prompts/depth-balanced.md?raw'
import depthDeepPrompt from '../../../../shared/prompts/depth-deep.md?raw'

export type ChatMessage = { role: 'user' | 'assistant'; content: string }
export type AnalysisDepth = 'concise' | 'balanced' | 'deep'

export type ChatPhase = 'readingContext' | 'waitingProvider' | 'generating' | 'validating'

export type ChatStreamEvent =
  | { type: 'started'; requestId: string }
  | { type: 'phase'; phase: ChatPhase; detail?: string | null }
  | { type: 'reasoning'; text: string }
  | { type: 'text'; delta: string }
  | { type: 'toolCall'; name: string; arguments: unknown }
  | { type: 'usage'; inputTokens: number; outputTokens: number; msToFirstToken: number }
  | { type: 'done'; finishReason: string }
  | { type: 'error'; code: string; message: string }

function buildSystemPrompt(mode: 'create' | 'edit', depth: AnalysisDepth, projectContext: string): string {
  const modeInstruction = (mode === 'create' ? modeCreatePrompt : modeEditPrompt).trim()
  const depthInstruction = (
    depth === 'deep'
      ? depthDeepPrompt
      : depth === 'concise'
        ? depthConcisePrompt
        : depthBalancedPrompt
  ).trim()
  return `${systemBasePrompt.trim()} ${modeInstruction} ${depthInstruction}\n\nContexto del proyecto seleccionado para esta solicitud:\n${projectContext}`
}

export async function cancelAIChat(requestId: string): Promise<boolean> {
  if (!requestId || !isTauri()) return false
  try {
    return await invoke<boolean>('chat_cancel', { requestId })
  } catch {
    return false
  }
}

export async function streamAIChat(input: {
  requestId?: string
  profile: ProviderProfile
  modelId: string
  messages: ChatMessage[]
  projectContext: string
  mode: 'create' | 'edit'
  depth: AnalysisDepth
  signal?: AbortSignal
  onEvent?: (event: ChatStreamEvent) => void
}): Promise<string> {
  const { requestId, profile, modelId, messages, projectContext, mode, depth, signal, onEvent } = input
  const resolvedRequestId = requestId ?? `chat-${crypto.randomUUID()}`

  if (isTauri()) {
    const channel = new Channel<ChatStreamEvent>()
    channel.onmessage = (event) => {
      onEvent?.(event)
    }

    const onAbort = () => {
      void cancelAIChat(resolvedRequestId)
    }
    if (signal) {
      if (signal.aborted) {
        void cancelAIChat(resolvedRequestId)
        throw new Error('Se canceló la operación.')
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }

    try {
      return await invoke<string>('chat_stream', {
        request: {
          requestId: resolvedRequestId,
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

  // Web mode fallback with real phase notifications and AbortSignal support
  const approxTokens = Math.max(1, Math.round(projectContext.length / 4))
  onEvent?.({ type: 'started', requestId: resolvedRequestId })
  onEvent?.({ type: 'phase', phase: 'readingContext', detail: `~${approxTokens} tokens` })
  onEvent?.({ type: 'phase', phase: 'waitingProvider', detail: modelId })

  const startedAt = performance.now()
  const answer = await sendAIChatWeb({ profile, modelId, messages, projectContext, mode, depth, signal })
  onEvent?.({ type: 'phase', phase: 'generating' })
  onEvent?.({ type: 'text', delta: answer })
  onEvent?.({
    type: 'usage',
    inputTokens: approxTokens,
    outputTokens: Math.max(1, Math.round(answer.length / 4)),
    msToFirstToken: Math.round(performance.now() - startedAt),
  })
  onEvent?.({ type: 'done', finishReason: 'stop' })
  return answer
}

export async function sendAIChat(input: {
  profile: ProviderProfile
  modelId: string
  messages: ChatMessage[]
  projectContext: string
  mode: 'create' | 'edit'
  depth: AnalysisDepth
  signal?: AbortSignal
}): Promise<string> {
  const { profile, modelId, messages, projectContext, mode, depth, signal } = input
  if (isTauri()) {
    return invoke<string>('chat_with_provider', {
      request: {
        profileId: profile.id,
        kind: profile.kind,
        baseUrl: profile.baseUrl,
        modelId,
        messages,
        projectContext,
        mode,
        depth,
      },
    })
  }
  return sendAIChatWeb({ profile, modelId, messages, projectContext, mode, depth, signal })
}

async function sendAIChatWeb(input: {
  profile: ProviderProfile
  modelId: string
  messages: ChatMessage[]
  projectContext: string
  mode: 'create' | 'edit'
  depth: AnalysisDepth
  signal?: AbortSignal
}): Promise<string> {
  const { profile, modelId, messages, projectContext, mode, depth, signal } = input
  const apiKey = getSessionKey(profile.id)
  const base = profile.baseUrl.replace(/\/+$/, '')
  const system = buildSystemPrompt(mode, depth, projectContext)
  const url = profile.kind === 'anthropic'
    ? `${base}/messages`
    : profile.kind === 'gemini'
      ? `${base}/models/${encodeURIComponent(modelId)}:generateContent`
      : `${base}/chat/completions`
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (profile.kind === 'anthropic') {
    headers['x-api-key'] = apiKey
    headers['anthropic-version'] = '2023-06-01'
  } else if (profile.kind === 'gemini') {
    if (apiKey) headers['x-goog-api-key'] = apiKey
  } else if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`
  }
  const history = messages.slice(-20)
  const body: Record<string, unknown> = profile.kind === 'anthropic'
    ? { model: modelId, max_tokens: 2048, system, messages: history }
    : profile.kind === 'gemini'
      ? { systemInstruction: { parts: [{ text: system }] }, contents: history.map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] })), generationConfig: { maxOutputTokens: 2048 } }
      : { model: modelId, messages: [{ role: 'system', content: system }, ...history], temperature: 0.6, max_tokens: 2048 }
  const isOpenAIReasoningModel = profile.kind === 'openai' && /^(o1|o3|o4|gpt-5)/i.test(modelId)
  if (isOpenAIReasoningModel) {
    delete body.temperature
    delete body.max_tokens
    body.max_completion_tokens = 2048
    body.reasoning_effort = depth === 'deep' ? 'high' : depth === 'concise' ? 'low' : 'medium'
  }
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(120_000),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = payload && typeof payload === 'object' ? payload as { error?: { message?: string }; message?: string } : {}
    throw new Error(error.error?.message || error.message || `El proveedor respondió con HTTP ${response.status}.`)
  }
  const result = payload as {
    choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[]
    content?: { type?: string; text?: string }[]
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const content = profile.kind === 'anthropic'
    ? result.content?.map((part) => part.text ?? '').join('')
    : profile.kind === 'gemini'
      ? result.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('')
      : typeof result.choices?.[0]?.message?.content === 'string'
        ? result.choices[0].message.content
        : result.choices?.[0]?.message?.content?.map((part) => part.text ?? '').join('')
  if (!content?.trim()) throw new Error('El proveedor no devolvió texto. Revisa el modelo y los permisos de la cuenta.')
  return content.trim()
}
