import { z } from 'zod'
import { invoke, isTauri } from '@tauri-apps/api/core'

export const PROVIDER_REGISTRY_KEY = 'sparta-ai-provider-registry-v1'
export const AI_TASKS = ['text', 'image', 'video', 'voice', 'audio'] as const
export type AITask = typeof AI_TASKS[number]
export type ProviderKind =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'veo'
  | 'fal'
  | 'runway'
  | 'video_local'
  | 'compatible'
  | 'groq'
  | 'deepseek'
  | 'openrouter'
  | 'mistral'
  | 'elevenlabs'
  | 'pollinations'
  | 'cloudflare'
  | 'huggingface'
export type ModelCapability = AITask | 'transcription'

export const providerKinds: { id: ProviderKind; name: string; defaultUrl: string; keyRequired: boolean }[] = [
  { id: 'veo', name: 'Google · Veo / Flow Video API', defaultUrl: 'https://generativelanguage.googleapis.com/v1beta', keyRequired: true },
  { id: 'fal', name: 'Fal.ai · Kling, Wan, Luma, Hailuo', defaultUrl: 'https://queue.fal.run', keyRequired: true },
  { id: 'runway', name: 'Runway · Gen-4 / Gen-3 Video', defaultUrl: 'https://api.dev.runwayml.com/v1', keyRequired: true },
  { id: 'video_local', name: 'Video Local · ComfyUI / Wan / LTX', defaultUrl: 'http://localhost:8188', keyRequired: false },
  { id: 'openai', name: 'OpenAI', defaultUrl: 'https://api.openai.com/v1', keyRequired: true },
  { id: 'anthropic', name: 'Anthropic · Claude', defaultUrl: 'https://api.anthropic.com/v1', keyRequired: true },
  { id: 'gemini', name: 'Google · Gemini', defaultUrl: 'https://generativelanguage.googleapis.com/v1beta', keyRequired: true },
  { id: 'elevenlabs', name: 'ElevenLabs · Voz y efectos', defaultUrl: 'https://api.elevenlabs.io/v1', keyRequired: true },
  { id: 'openrouter', name: 'OpenRouter · Multimodal', defaultUrl: 'https://openrouter.ai/api/v1', keyRequired: true },
  { id: 'groq', name: 'Groq · Texto y voz', defaultUrl: 'https://api.groq.com/openai/v1', keyRequired: true },
  { id: 'mistral', name: 'Mistral AI', defaultUrl: 'https://api.mistral.ai/v1', keyRequired: true },
  { id: 'deepseek', name: 'DeepSeek', defaultUrl: 'https://api.deepseek.com', keyRequired: true },
  { id: 'pollinations', name: 'Pollinations · Imágenes Gratis (FLUX)', defaultUrl: 'https://image.pollinations.ai', keyRequired: false },
  { id: 'cloudflare', name: 'Cloudflare Workers AI · FLUX Gratis', defaultUrl: 'https://api.cloudflare.com/client/v4/accounts/TU_ACCOUNT_ID/ai/run', keyRequired: true },
  { id: 'huggingface', name: 'Hugging Face · FLUX / SDXL Gratis', defaultUrl: 'https://router.huggingface.co/hf-inference/models', keyRequired: true },
  { id: 'compatible', name: 'Compatible con OpenAI', defaultUrl: 'http://localhost:11434/v1', keyRequired: false },
]

export const modelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  capabilities: z.array(z.enum(['text', 'image', 'video', 'voice', 'audio', 'transcription'])),
  verified: z.boolean().optional(),
})
export const profileSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['openai', 'anthropic', 'gemini', 'veo', 'fal', 'runway', 'video_local', 'compatible', 'groq', 'deepseek', 'openrouter', 'mistral', 'elevenlabs', 'pollinations', 'cloudflare', 'huggingface']),
  name: z.string().min(1),
  baseUrl: z.string().url(),
  status: z.enum(['pending', 'connected', 'error']),
  models: z.array(modelSchema),
  keyConfigured: z.boolean().optional(),
  lastChecked: z.string().optional(),
  error: z.string().optional(),
})
export const registrySchema = z.object({
  profiles: z.array(profileSchema),
  assignments: z.record(z.string(), z.string()),
  fallbackAssignments: z.record(z.string(), z.string()).optional(),
  pinnedAssignments: z.record(z.string(), z.boolean()).optional(),
})
export type AIModel = z.infer<typeof modelSchema>
export type ProviderProfile = z.infer<typeof profileSchema>
export type ProviderRegistry = z.infer<typeof registrySchema>

const emptyRegistry: ProviderRegistry = { profiles: [], assignments: {} }
const sessionKeys = new Map<string, string>()
const supportedCapabilities: ModelCapability[] = ['text', 'image', 'video', 'voice', 'audio', 'transcription']

export const PROVIDER_ALLOWED_CAPABILITIES: Record<ProviderKind, ModelCapability[]> = {
  openai: ['text', 'image', 'video', 'voice', 'audio', 'transcription'],
  anthropic: ['text'],
  gemini: ['text', 'image', 'video', 'voice', 'audio', 'transcription'],
  veo: ['video'],
  fal: ['video', 'image'],
  runway: ['video'],
  video_local: ['video'],
  elevenlabs: ['voice', 'audio'],
  groq: ['text', 'transcription'],
  mistral: ['text'],
  deepseek: ['text'],
  openrouter: ['text', 'image', 'video', 'voice', 'audio'],
  pollinations: ['image'],
  cloudflare: ['image'],
  huggingface: ['image'],
  compatible: ['text', 'image', 'video', 'voice', 'audio', 'transcription'],
}

export function supportsTextChatKind(kind: ProviderKind): boolean {
  return PROVIDER_ALLOWED_CAPABILITIES[kind]?.includes('text') ?? false
}

function scoreModelForTask(task: ModelCapability, profile: ProviderProfile, model: AIModel): number {
  const id = `${profile.kind}:${model.id}:${model.name}`.toLowerCase()
  let score = 10
  if (model.verified === false) score -= 5
  if (task === 'text') {
    if (/gemini-2\.5-flash(?!-lite|-image|-tts)/.test(id)) score += 72
    else if (/gemini-2\.5-flash-lite/.test(id)) score += 68
    else if (/gemini-3|gemini-2\.5-pro|claude-sonnet-4|claude-opus-4|gpt-5|gpt-4\.1|gpt-4o/.test(id)) score += 64
    else if (/gemini-2\.0|gemini-1\.5|claude|gpt-4|deepseek|qwen|llama-3\.3|gpt-oss/.test(id)) score += 45
    else if (/gemma/.test(id)) score += 20
    if (profile.kind === 'gemini' || profile.kind === 'openai' || profile.kind === 'anthropic') score += 15
    if (/preview|exp/.test(id)) score -= 4
  } else if (task === 'video') {
    if (/veo-3\.1/.test(id)) score += 75
    else if (/veo-3|veo-3\.0/.test(id)) score += 68
    else if (/kling-video|gen4|veo-2/.test(id)) score += 55
    else if (/wan|luma|hailuo|ltx|hunyuan/.test(id)) score += 40
    if (/fast/.test(id)) score -= 3
  } else if (task === 'voice') {
    if (/eleven_multilingual_v2|eleven_flash/.test(id)) score += 60
    else if (/tts|speech|voice/.test(id)) score += 40
  } else if (task === 'audio') {
    if (/text_to_sound_v3|text_to_sound_v2|lyria-3/.test(id)) score += 65
    else if (/lyria-002|lyria/.test(id)) score += 55
    else if (/sound|music|audio/.test(id)) score += 35
  } else if (task === 'image') {
    if (/gemini-3\.1-flash-image(?!-lite)/.test(id)) score += 75 // Nano Banana 2 (default)
    else if (/gemini-3-pro-image/.test(id)) score += 70 // Nano Banana Pro
    else if (/gemini-3\.1-flash-lite-image/.test(id)) score += 60 // Nano Banana 2 Lite
    else if (/imagen-4|gpt-image|flux/.test(id)) score += 60
    else if (/gemini-2\.5-flash-image/.test(id)) score += 50 // Nano Banana legacy
    else if (/imagen-3|dall-e|image/.test(id)) score += 40
  }
  return score
}

const CURATED_GEMINI_IMAGE_FALLBACK: AIModel[] = [
  { id: 'gemini-3.1-flash-image', name: 'Nano Banana 2', capabilities: ['image'], verified: false },
  { id: 'gemini-3-pro-image', name: 'Nano Banana Pro', capabilities: ['image'], verified: false },
  { id: 'gemini-3.1-flash-lite-image', name: 'Nano Banana 2 Lite', capabilities: ['image'], verified: false },
  { id: 'gemini-2.5-flash-image', name: 'Nano Banana (legacy)', capabilities: ['image'], verified: false },
]

// Google's GET /v1beta/models often omits Veo models even when the same Gemini API key
// can invoke them via :predictLongRunning. Keep them as unverified fallbacks when absent.
const CURATED_GEMINI_VIDEO_FALLBACK: AIModel[] = [
  { id: 'veo-3.1-generate-preview', name: 'Google Veo 3.1', capabilities: ['video'], verified: false },
  { id: 'veo-3.1-fast-generate-preview', name: 'Google Veo 3.1 Fast', capabilities: ['video'], verified: false },
  { id: 'veo-3.0-generate-001', name: 'Google Veo 3.0', capabilities: ['video'], verified: false },
  { id: 'veo-2.0-generate-001', name: 'Google Veo 2.0 (legacy)', capabilities: ['video'], verified: false },
]

// Google Lyria music generation models (often omitted from GET /v1beta/models).
const CURATED_GEMINI_AUDIO_FALLBACK: AIModel[] = [
  { id: 'lyria-3-clip-preview', name: 'Google Lyria 3 (Música)', capabilities: ['audio'], verified: false },
  { id: 'lyria-002', name: 'Google Lyria 2 (Música)', capabilities: ['audio'], verified: false },
]

function mergeCuratedGeminiModels(models: AIModel[]): AIModel[] {
  const hasImage = models.some((m) => m.capabilities.includes('image'))
  const hasVideo = models.some((m) => m.capabilities.includes('video'))
  const hasAudio = models.some((m) => m.capabilities.includes('audio'))
  if (hasImage && hasVideo && hasAudio) return models
  const seen = new Set(models.map((m) => m.id))
  const extras: AIModel[] = []
  if (!hasImage) {
    extras.push(...CURATED_GEMINI_IMAGE_FALLBACK.filter((c) => !seen.has(c.id)))
  }
  if (!hasVideo) {
    extras.push(...CURATED_GEMINI_VIDEO_FALLBACK.filter((c) => !seen.has(c.id)))
  }
  if (!hasAudio) {
    extras.push(...CURATED_GEMINI_AUDIO_FALLBACK.filter((c) => !seen.has(c.id)))
  }
  return [...models, ...extras]
}

export function sanitizeAndAutoAssignRegistry(registry: ProviderRegistry): ProviderRegistry {
  const profiles: ProviderProfile[] = registry.profiles.map((profile) => {
    const allowed = PROVIDER_ALLOWED_CAPABILITIES[profile.kind] ?? supportedCapabilities
    const baseModels = profile.kind === 'gemini' ? mergeCuratedGeminiModels(profile.models) : profile.models
    const models = baseModels
      .map((model) => ({
        ...model,
        capabilities: model.capabilities.filter((cap) => allowed.includes(cap)),
      }))
      .filter((model) => model.capabilities.length > 0)
    return { ...profile, models }
  })

  const tasks: ModelCapability[] = ['text', 'image', 'video', 'voice', 'audio']
  const assignments: Record<string, string> = { ...registry.assignments }
  const fallbackAssignments: Record<string, string> = { ...(registry.fallbackAssignments ?? {}) }
  const pinnedAssignments: Record<string, boolean> = { ...(registry.pinnedAssignments ?? {}) }

  const isKeyValidForTask = (key: string | undefined, task: ModelCapability) => {
    if (!key) return false
    const idx = key.indexOf('::')
    if (idx < 0) return false
    const pId = key.slice(0, idx)
    const mId = key.slice(idx + 2)
    const prof = profiles.find((p) => p.id === pId)
    const mod = prof?.models.find((m) => m.id === mId)
    return Boolean(prof && mod && mod.capabilities.includes(task))
  }

  for (const task of tasks) {
    const currentKey = assignments[task]
    const currentValid = isKeyValidForTask(currentKey, task)

    if (currentValid && pinnedAssignments[task]) {
      // Keep user-pinned assignment
    } else if (!currentValid) {
      delete assignments[task]
      delete pinnedAssignments[task]
      const candidates: Array<{ key: string; score: number }> = []
      for (const prof of profiles) {
        for (const mod of prof.models) {
          if (mod.capabilities.includes(task)) {
            candidates.push({
              key: `${prof.id}::${mod.id}`,
              score: scoreModelForTask(task, prof, mod),
            })
          }
        }
      }
      candidates.sort((a, b) => b.score - a.score)
      if (candidates[0]) {
        assignments[task] = candidates[0].key
      }
    }

    const fbKey = fallbackAssignments[task]
    if (fbKey && (!isKeyValidForTask(fbKey, task) || fbKey === assignments[task])) {
      delete fallbackAssignments[task]
    }
  }

  return {
    profiles,
    assignments,
    ...(Object.keys(fallbackAssignments).length > 0 ? { fallbackAssignments } : {}),
    ...(Object.keys(pinnedAssignments).length > 0 ? { pinnedAssignments } : {}),
  }
}

export type ModelBadgeKind = 'recommended' | 'unverified' | 'legacy' | 'preview'

export function getModelBadge(model: AIModel): ModelBadgeKind | null {
  if (model.verified === false) return 'unverified'
  const id = model.id.toLowerCase()
  if (/gemini-3\.1-flash-image(?!-lite)|gemini-3-pro-image|veo-3|eleven_multilingual_v2|gpt-5|claude-sonnet-4|claude-opus-4/.test(id)) {
    return 'recommended'
  }
  if (/gemini-2\.5-flash-image|gemini-2\.0|veo-2|dall-e-2/.test(id)) {
    return 'legacy'
  }
  if (/preview|exp/.test(id)) {
    return 'preview'
  }
  return null
}

export function summarizeDiscoveredModels(models: AIModel[]): string {
  const counts: Record<AITask, number> = { text: 0, image: 0, video: 0, voice: 0, audio: 0 }
  for (const model of models) {
    for (const task of AI_TASKS) {
      if (model.capabilities.includes(task)) counts[task] += 1
    }
  }
  const labels: Record<AITask, string> = {
    text: 'texto',
    image: 'imagen',
    video: 'video',
    voice: 'voz',
    audio: 'audio',
  }
  const parts = AI_TASKS.filter((task) => counts[task] > 0).map((task) => `${counts[task]} ${labels[task]}`)
  return parts.length > 0 ? `${models.length} modelos (${parts.join(' · ')})` : `${models.length} modelos`
}

/**
 * Returns true when an error message indicates rate limit, quota exhaustion,
 * or model unavailability where automatically trying a fallback model can succeed.
 */
export function isQuotaOrModelUnavailableError(reason: unknown): boolean {
  const msg = (reason instanceof Error ? reason.message : String(reason ?? '')).toLowerCase()
  return /429|quota|cuota|rate[\s-]?limit|límite de uso|limite de uso|too many requests|resource_exhausted|not found|404|no está disponible|unavailable|overloaded|503/.test(
    msg,
  )
}

/**
 * Returns an ordered list of fallback `{ profile, model, key }` candidates for `task`,
 * starting with the user's configured `fallbackAssignments[task]`, followed by the
 * highest-scoring remaining compatible models (excluding `excludeKey`).
 */
export function resolveFallbackCandidates(
  registry: ProviderRegistry,
  task: AITask,
  excludeKey: string,
  maxCandidates = 3,
): Array<{ key: string; profile: ProviderProfile; model: AIModel }> {
  const out: Array<{ key: string; profile: ProviderProfile; model: AIModel }> = []
  const seen = new Set<string>([excludeKey])

  const pushByKey = (key: string | undefined) => {
    if (!key || seen.has(key)) return
    const idx = key.indexOf('::')
    if (idx < 0) return
    const pId = key.slice(0, idx)
    const mId = key.slice(idx + 2)
    const profile = registry.profiles.find((p) => p.id === pId)
    const model = profile?.models.find((m) => m.id === mId && m.capabilities.includes(task))
    if (profile && model) {
      seen.add(key)
      out.push({ key, profile, model })
    }
  }

  // 1. User-configured secondary fallback always goes first
  pushByKey(registry.fallbackAssignments?.[task])

  // 2. Remaining compatible models ordered by score (preferring reliable GA models)
  const scored: Array<{ key: string; profile: ProviderProfile; model: AIModel; score: number }> = []
  for (const profile of registry.profiles) {
    if (task === 'text' && !supportsTextChatKind(profile.kind)) continue
    for (const model of profile.models) {
      if (!model.capabilities.includes(task)) continue
      const key = `${profile.id}::${model.id}`
      if (seen.has(key)) continue
      scored.push({
        key,
        profile,
        model,
        score: scoreModelForTask(task, profile, model),
      })
    }
  }
  scored.sort((a, b) => b.score - a.score)

  for (const item of scored) {
    if (out.length >= maxCandidates) break
    seen.add(item.key)
    out.push({ key: item.key, profile: item.profile, model: item.model })
  }

  return out
}

export function readProviderRegistry(): ProviderRegistry {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(PROVIDER_REGISTRY_KEY) || 'null')
    const parsed = registrySchema.safeParse(value)
    return parsed.success ? sanitizeAndAutoAssignRegistry(parsed.data) : emptyRegistry
  } catch { return emptyRegistry }
}

export function writeProviderRegistry(value: ProviderRegistry) {
  const safe = sanitizeAndAutoAssignRegistry(registrySchema.parse(value))
  window.localStorage.setItem(PROVIDER_REGISTRY_KEY, JSON.stringify(safe))
}

export function setSessionKey(profileId: string, key: string) {
  if (key) sessionKeys.set(profileId, key)
  else sessionKeys.delete(profileId)
}

export function forgetSessionKey(profileId: string) { sessionKeys.delete(profileId) }
export function clearSessionKeys() { sessionKeys.clear() }
export function hasSessionKey(profileId: string) { return Boolean(sessionKeys.get(profileId)) }
export function getSessionKey(profileId: string) { return sessionKeys.get(profileId) ?? '' }

function responseError(body: unknown, status: number) {
  if (body && typeof body === 'object') {
    const obj = body as { error?: { message?: string }; message?: string }
    if (obj.error?.message) return obj.error.message
    if (obj.message) return obj.message
  }
  return `La solicitud falló (HTTP ${status}).`
}

async function requestJson(url: string, headers: Record<string, string>) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(responseError(body, response.status))
  return body
}

function listFrom(body: unknown): unknown[] {
  if (!body || typeof body !== 'object' || !Array.isArray((body as { data?: unknown }).data)) return []
  return (body as { data: unknown[] }).data
}

function modelId(value: unknown) {
  return value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string' ? (value as { id: string }).id : ''
}

function inferredTextCapabilities(id: string): ModelCapability[] {
  const lowered = id.toLowerCase()
  if (/dall-e|gpt-image|stable-diffusion|flux|imagen|image-gen/.test(lowered)) return ['image']
  if (/tts|text-to-speech|speech|voice/.test(lowered)) return ['voice']
  if (/whisper|transcri/.test(lowered)) return ['transcription']
  if (/text-to-sound|sound-generation|sound-effects|stable-audio|music-gen|audio-gen|eleven_text_to_sound/.test(lowered)) return ['audio']
  if (/sora|veo|kling|wan|ltx|runway|luma|hailuo|hunyuan|cogvideo|video/.test(lowered)) return ['video']
  return ['text']
}

const CURATED_VIDEO_MODELS: Partial<Record<ProviderKind, AIModel[]>> = {
  veo: [
    { id: 'veo-3.0-generate-preview', name: 'Google Veo 3 (Flow Quality)', capabilities: ['video'] },
    { id: 'veo-3.0-fast-generate-preview', name: 'Google Veo 3 Fast', capabilities: ['video'] },
    { id: 'veo-2.0-generate-001', name: 'Google Veo 2', capabilities: ['video'] },
  ],
  fal: [
    { id: 'fal-ai/kling-video/v2.1/master/text-to-video', name: 'Kling 2.1 Master (Fal.ai)', capabilities: ['video'] },
    { id: 'fal-ai/wan-25-preview/text-to-video', name: 'Wan 2.5 Text-to-Video (Fal.ai)', capabilities: ['video'] },
    { id: 'fal-ai/luma-dream-machine/ray-2', name: 'Luma Ray 2 (Fal.ai)', capabilities: ['video'] },
    { id: 'fal-ai/minimax/hailuo-02/standard/text-to-video', name: 'Hailuo 02 (Fal.ai)', capabilities: ['video'] },
  ],
  runway: [
    { id: 'gen4_turbo', name: 'Runway Gen-4 Turbo', capabilities: ['video'] },
    { id: 'gen3a_turbo', name: 'Runway Gen-3 Alpha Turbo', capabilities: ['video'] },
  ],
  video_local: [
    { id: 'wan-2.1-t2v', name: 'Wan 2.1 Local (Text-to-Video)', capabilities: ['video'] },
    { id: 'ltx-video', name: 'LTX-Video Local (Rápido)', capabilities: ['video'] },
    { id: 'hunyuan-video', name: 'HunyuanVideo Local', capabilities: ['video'] },
    { id: 'cogvideox', name: 'CogVideoX Local', capabilities: ['video'] },
  ],
  pollinations: [
    { id: 'flux', name: 'FLUX (Gratis · Pollinations)', capabilities: ['image'] },
    { id: 'turbo', name: 'Turbo Rápido (Gratis · Pollinations)', capabilities: ['image'] },
  ],
  cloudflare: [
    { id: '@cf/black-forest-labs/flux-1-schnell', name: 'FLUX.1 Schnell (Cloudflare Gratis)', capabilities: ['image'] },
    { id: '@cf/stabilityai/stable-diffusion-xl-base-1.0', name: 'SDXL Base 1.0 (Cloudflare Gratis)', capabilities: ['image'] },
  ],
  huggingface: [
    { id: 'black-forest-labs/FLUX.1-schnell', name: 'FLUX.1 Schnell (Hugging Face)', capabilities: ['image'] },
    { id: 'stabilityai/stable-diffusion-xl-base-1.0', name: 'Stable Diffusion XL (Hugging Face)', capabilities: ['image'] },
  ],
}

export async function discoverModels(profile: Pick<ProviderProfile, 'id' | 'kind' | 'baseUrl'>, apiKey: string): Promise<AIModel[]> {
  const root = profile.baseUrl.replace(/\/+$/, '')

  // Dedicated Video Generation providers (Cloud & Local)
  if (profile.kind === 'veo') {
    const curated = CURATED_VIDEO_MODELS.veo ?? []
    try {
      const headers: Record<string, string> = apiKey ? { 'x-goog-api-key': apiKey } : {}
      const result = await requestJson(`${root}/models`, headers)
      const raw = result && typeof result === 'object' && Array.isArray((result as { models?: unknown }).models)
        ? (result as { models: unknown[] }).models
        : []
      const discovered = raw
        .map((item) => {
          const row = item as { name?: string; displayName?: string }
          const id = row.name?.replace(/^models\//, '') ?? ''
          if (!/veo/i.test(id)) return null
          return { id, name: row.displayName || id, capabilities: ['video'] as ModelCapability[] }
        })
        .filter((item): item is AIModel => item !== null)
      return discovered.length ? discovered : curated
    } catch {
      return curated
    }
  }
  if (profile.kind === 'fal' || profile.kind === 'runway' || profile.kind === 'pollinations' || profile.kind === 'cloudflare' || profile.kind === 'huggingface') {
    return CURATED_VIDEO_MODELS[profile.kind] ?? []
  }
  if (profile.kind === 'video_local') {
    try {
      const result = await requestJson(`${root}/models`, apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
      const rows = listFrom(result)
      const discovered = rows
        .map((item) => {
          const id = modelId(item)
          if (!id) return null
          const label = item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string'
            ? (item as { name: string }).name
            : id
          return { id, name: label, capabilities: ['video'] as ModelCapability[] }
        })
        .filter((item): item is AIModel => item !== null)
      if (discovered.length) return discovered
    } catch {
      // Fall back to standard local video model IDs (ComfyUI / Wan / LTX-Video)
    }
    return CURATED_VIDEO_MODELS.video_local ?? []
  }

  if (isTauri()) {
    return invoke<AIModel[]>('list_provider_models', {
      request: { profileId: profile.id, kind: profile.kind, baseUrl: profile.baseUrl, apiKey: apiKey || null },
    })
  }
  let body: unknown
  if (profile.kind === 'elevenlabs') {
    const headers: Record<string, string> = apiKey ? { 'xi-api-key': apiKey } : {}
    const result = await requestJson(`${root}/models`, headers)
    const raw = Array.isArray(result) ? result : []
    const models = raw.map((item) => {
      const row = item as { model_id?: string; name?: string; can_do_text_to_speech?: boolean; can_do_voice_conversion?: boolean }
      if (!row.model_id) return null
      const capabilities: ModelCapability[] = []
      if (row.can_do_text_to_speech) capabilities.push('voice')
      if (row.can_do_voice_conversion && !capabilities.includes('voice')) capabilities.push('voice')
      return { id: row.model_id, name: row.name || row.model_id, capabilities }
    }).filter((model): model is AIModel => model !== null)
    // The sound-effects API documents these two selectable model IDs separately from GET /models.
    models.push(
      { id: 'eleven_text_to_sound_v2', name: 'Eleven Text to Sound v2', capabilities: ['audio'] },
      { id: 'eleven_text_to_sound_v3', name: 'Eleven Text to Sound v3', capabilities: ['audio'] },
    )
    return models.sort((a, b) => a.name.localeCompare(b.name))
  }
  if (profile.kind === 'openai' || profile.kind === 'compatible' || profile.kind === 'groq' || profile.kind === 'deepseek' || profile.kind === 'openrouter' || profile.kind === 'mistral') {
    const path = profile.kind === 'openrouter' ? '/models?output_modalities=all' : '/models'
    const result = await requestJson(`${root}${path}`, apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
    if (profile.kind === 'openrouter' && result && typeof result === 'object' && Array.isArray((result as { data?: unknown }).data)) {
      body = { data: (result as { data: Record<string, unknown>[] }).data.map((row) => {
        const architecture = row.architecture as { output_modalities?: unknown } | undefined
        const outputs = Array.isArray(architecture?.output_modalities) ? architecture.output_modalities.filter((value): value is string => typeof value === 'string') : []
        const capabilities: ModelCapability[] = []
        if (outputs.includes('text')) capabilities.push('text')
        if (outputs.includes('image')) capabilities.push('image')
        if (outputs.includes('audio')) capabilities.push('audio')
        if (outputs.includes('video')) capabilities.push('video')
        return { ...row, displayName: row.name, capabilities: capabilities.length ? capabilities : ['text'] }
      }) }
    } else body = result
  } else if (profile.kind === 'anthropic') {
    body = await requestJson(`${root}/models?limit=1000`, { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' })
  } else {
    const headers: Record<string, string> = apiKey ? { 'x-goog-api-key': apiKey } : {}
    const result = await requestJson(`${root}/models`, headers)
    const raw = result && typeof result === 'object' && Array.isArray((result as { models?: unknown }).models) ? (result as { models: unknown[] }).models : []
    const discovered = raw
      .map((item) => {
        const row = item as { name?: string; displayName?: string; supportedGenerationMethods?: string[] }
        const id = row.name?.replace(/^models\//, '') ?? ''
        const lower = id.toLowerCase()
        const supports = row.supportedGenerationMethods ?? []
        let capabilities: ModelCapability[] = []
        if (lower.includes('imagen') || lower.includes('-image')) {
          capabilities = ['image']
        } else if (lower.includes('tts')) {
          capabilities = ['voice']
        } else if (lower.includes('veo') || supports.some((m) => /predictLongRunning/i.test(m))) {
          capabilities = ['video']
        } else if (lower.includes('lyria')) {
          capabilities = ['audio']
        } else if (lower.includes('embedding') || lower.startsWith('aqa') || lower.includes('moderation')) {
          capabilities = []
        } else if (supports.some((m) => /generateContent/i.test(m))) {
          capabilities = ['text']
        }
        return { id, displayName: row.displayName, capabilities }
      })
      .filter((m) => m.id && m.capabilities.length > 0)
    const hasImage = discovered.some((m) => m.capabilities.includes('image'))
    const hasVideo = discovered.some((m) => m.capabilities.includes('video'))
    const hasAudio = discovered.some((m) => m.capabilities.includes('audio'))
    const fallbackExtras = [
      ...(hasImage ? [] : CURATED_GEMINI_IMAGE_FALLBACK),
      ...(hasVideo ? [] : CURATED_GEMINI_VIDEO_FALLBACK),
      ...(hasAudio ? [] : CURATED_GEMINI_AUDIO_FALLBACK),
    ].map((c) => ({
      id: c.id,
      displayName: c.name,
      capabilities: c.capabilities,
      verified: false,
    }))
    const merged = [...discovered, ...fallbackExtras]
    body = { data: merged }
  }
  const rows = listFrom(body)
  const models = rows.map((item) => {
    const id = modelId(item)
    if (!id) return null
    const customCapabilities = item && typeof item === 'object' && Array.isArray((item as { capabilities?: unknown }).capabilities)
      ? (item as { capabilities: unknown[] }).capabilities.filter((cap): cap is ModelCapability => supportedCapabilities.includes(cap as ModelCapability))
      : inferredTextCapabilities(id)
    const name = item && typeof item === 'object' && typeof (item as { displayName?: unknown }).displayName === 'string'
      ? (item as { displayName: string }).displayName : id
    const verified = item && typeof item === 'object' && typeof (item as { verified?: unknown }).verified === 'boolean'
      ? (item as { verified: boolean }).verified : undefined
    if (customCapabilities.length === 0) return null
    return verified !== undefined ? { id, name, capabilities: customCapabilities, verified } : { id, name, capabilities: customCapabilities }
  }).filter((model): model is AIModel => model !== null)
  return models.sort((a, b) => a.name.localeCompare(b.name))
}

export function makeProviderId() {
  return crypto.randomUUID()
}

