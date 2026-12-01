import { invoke, isTauri } from '@tauri-apps/api/core'
import { getSessionKey, type ProviderProfile } from './ai-provider-registry'

export type ChatMessage = { role: 'user' | 'assistant'; content: string }
export type AnalysisDepth = 'concise' | 'balanced' | 'deep'

export async function sendAIChat(input: {
  profile: ProviderProfile
  modelId: string
  messages: ChatMessage[]
  projectContext: string
  mode: 'create' | 'edit'
  depth: AnalysisDepth
}): Promise<string> {
  const { profile, modelId, messages, projectContext, mode, depth } = input
  if (isTauri()) return invoke<string>('chat_with_provider', {
    request: {
      profileId: profile.id, kind: profile.kind, baseUrl: profile.baseUrl, modelId,
      messages, projectContext, mode, depth,
    },
  })

  const apiKey = getSessionKey(profile.id)
  const base = profile.baseUrl.replace(/\/+$/, '')
  const modeInstruction = mode === 'create'
    ? [
        'Estás en modo CREAR VIDEO dentro de Sparta Video.',
        'ANTES de proponer clips o subtítulos, analiza la idea del usuario y el estado actual del proyecto (formato de secuencia, duración, medios ya cargados).',
        '1) Entrega una respuesta clara y concisa en texto (máximo 2-3 párrafos cortos) explicando tu enfoque creativo y cualquier ajuste clave de formato o ritmo. Si la petición es ambigua, incluye 2 preguntas cortas al final para afinar.',
        '2) Genera SIEMPRE una GUÍA PREVIA DE CREACIÓN estructurada y una propuesta inicial aplicable en Sparta Video dentro de un único bloque ```json al final (SIN escribir ningún título ni encabezado tipo "Bloque JSON" antes del bloque).',
        '3) NUNCA menciones programas externos (ni After Effects, ni Premiere, ni CapCut). Todos los pasos deben corresponder a Sparta Video (línea de tiempo, pistas, presets animados: "hormozi-karaoke", "capcut-pop-pill", "cine-sub-minimal", "editorial-hook", "kinetic-neon-glow", "lower-third-studio", "typewriter-docu", "bounce-viral", marcadores, pestaña Audio para voz/música, Transcripción y limpieza).',
        'Formato exacto del bloque ```json final: { "title": "...", "summary": "...", "guide": { "objective": "...", "format": "9:16 Vertical · 1080×1920 · 30 fps", "estimatedDuration": "15 s", "hook": "Frase o golpe visual de los primeros 3 s", "scenes": [ { "timeRange": "0:00–0:03", "title": "Gancho", "visual": "Qué se ve en pantalla", "audioOrText": "Voz en off o texto en pantalla" } ], "checklist": [ "Paso accionable dentro de Sparta Video" ] }, "operations": [ { "type": "set_sequence", "width": 1080, "height": 1920, "frameRate": 30 }, { "type": "add_marker", "time": 0, "label": "Escena 1: Gancho" }, { "type": "add_text_clip", "text": "TITULAR GANCHO", "start": 0, "duration": 3, "presetId": "editorial-hook" }, { "type": "generate_subtitles", "presetId": "hormozi-karaoke", "entries": [ { "text": "Línea 1 del guion", "start": 0, "duration": 2.5 } ] } ] }.',
      ].join(' ')
    : [
        'Estás en modo EDITAR PROYECTO dentro de Sparta Video.',
        'Analiza en profundidad el contexto real del proyecto: resolución y relación de aspecto, duración, clips con sus IDs reales, silencios o huecos entre clips, niveles de volumen, fades, presencia o ausencia de subtítulos, marcadores y transcripción si está disponible.',
        'Señala hallazgos concretos con tiempos e IDs reales (no consejos genéricos ni menciones a software externo).',
        'Cuando propongas cambios aplicables en la línea de tiempo, incluye al final un único bloque ```json (SIN escribir ningún título ni encabezado tipo "Bloque JSON" antes del bloque) con formato: { "title": "...", "summary": "...", "operations": [ { "type": "add_text_clip", "text": "TÍTULO IMPACTO", "start": 0, "duration": 3, "presetId": "hormozi-karaoke" }, { "type": "generate_subtitles", "presetId": "hormozi-karaoke", "entries": [ { "text": "SUBTÍTULO DINÁMICO", "start": 0, "duration": 2.5 } ] }, { "type": "add_marker", "time": 0, "label": "..." }, { "type": "set_clip_volume", "clipId": "c1", "volume": 80 }, { "type": "set_clip_fades", "clipId": "c1", "fadeIn": 0.4, "fadeOut": 0.4 }, { "type": "split_clip", "clipId": "c1", "time": 5 }, { "type": "move_clip", "clipId": "c1", "start": 0, "duration": 4 }, { "type": "set_clip_transform", "clipId": "c1", "scaleX": 110, "scaleY": 110 }, { "type": "pack_clips" }, { "type": "set_sequence", "width": 1080, "height": 1920, "frameRate": 30 } ] } usando exclusivamente los IDs reales del contexto.',
      ].join(' ')
  const depthInstruction = depth === 'deep'
    ? 'Haz un análisis cuidadoso y profundo. Comprueba supuestos, señala riesgos y termina con una recomendación concreta. Expón una explicación breve, no razonamiento interno privado.'
    : depth === 'concise'
      ? 'Responde de forma breve y directa, priorizando la acción más útil.'
      : 'Da una respuesta equilibrada, con los pasos y detalles necesarios. No reveles razonamiento interno privado.'
  const system = `Eres Sparta AI, asistente de edición de video. Responde en español salvo que la persona escriba en inglés. ${modeInstruction} ${depthInstruction}\n\nContexto actual del proyecto (datos locales seleccionados para esta solicitud):\n${projectContext}`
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
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) })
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
