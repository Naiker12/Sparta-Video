import { beforeEach, describe, expect, it } from 'vitest'
import {
  PROVIDER_REGISTRY_KEY,
  getModelBadge,
  isQuotaOrModelUnavailableError,
  readProviderRegistry,
  resolveFallbackCandidates,
  sanitizeAndAutoAssignRegistry,
  summarizeDiscoveredModels,
  type ProviderRegistry,
} from './ai-provider-registry'

describe('ai-provider-registry', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('discards models with no allowed capabilities instead of forcing text', () => {
    const input: ProviderRegistry = {
      profiles: [
        {
          id: 'p-anth',
          kind: 'anthropic',
          name: 'Anthropic',
          baseUrl: 'https://api.anthropic.com/v1',
          status: 'connected',
          models: [
            { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', capabilities: ['text'] },
            { id: 'invalid-image-only', name: 'Invalid Image', capabilities: ['image'] },
            { id: 'empty-cap', name: 'Empty', capabilities: [] },
          ],
        },
      ],
      assignments: {},
    }

    const sanitized = sanitizeAndAutoAssignRegistry(input)
    expect(sanitized.profiles[0].models.map((m) => m.id)).toEqual(['claude-sonnet-4'])
    expect(sanitized.assignments.text).toBe('p-anth::claude-sonnet-4')
    expect(sanitized.assignments.image).toBeUndefined()
  })

  it('prioritizes Nano Banana 2 over legacy image models and does not inject fallback when image models exist', () => {
    const input: ProviderRegistry = {
      profiles: [
        {
          id: 'p-gem',
          kind: 'gemini',
          name: 'Google Gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          status: 'connected',
          models: [
            { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', capabilities: ['text'] },
            { id: 'gemini-2.5-flash-image', name: 'Nano Banana (legacy)', capabilities: ['image'] },
            { id: 'gemini-3.1-flash-image', name: 'Nano Banana 2', capabilities: ['image'] },
            { id: 'gemini-3-pro-image', name: 'Nano Banana Pro', capabilities: ['image'] },
            { id: 'veo-3.1-generate-preview', name: 'Google Veo 3.1', capabilities: ['video'] },
            { id: 'lyria-3-clip-preview', name: 'Google Lyria 3', capabilities: ['audio'] },
          ],
        },
      ],
      assignments: {},
    }

    const sanitized = sanitizeAndAutoAssignRegistry(input)
    expect(sanitized.assignments.image).toBe('p-gem::gemini-3.1-flash-image')
    expect(sanitized.assignments.text).toBe('p-gem::gemini-2.5-flash')
    expect(sanitized.assignments.video).toBe('p-gem::veo-3.1-generate-preview')
    expect(sanitized.assignments.audio).toBe('p-gem::lyria-3-clip-preview')
    // No unverified fallback injected when real image, video, and audio models are already present
    expect(sanitized.profiles[0].models.some((m) => m.verified === false)).toBe(false)
  })

  it('adds unverified Nano Banana fallback only when Gemini discovery returns no image models', () => {
    const input: ProviderRegistry = {
      profiles: [
        {
          id: 'p-gem-text',
          kind: 'gemini',
          name: 'Google Gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          status: 'connected',
          models: [{ id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', capabilities: ['text'] }],
        },
      ],
      assignments: {},
    }

    const sanitized = sanitizeAndAutoAssignRegistry(input)
    const imageModels = sanitized.profiles[0].models.filter((m) => m.capabilities.includes('image'))
    const videoModels = sanitized.profiles[0].models.filter((m) => m.capabilities.includes('video'))
    const audioModels = sanitized.profiles[0].models.filter((m) => m.capabilities.includes('audio'))
    expect(imageModels.length).toBeGreaterThanOrEqual(3)
    expect(imageModels.every((m) => m.verified === false)).toBe(true)
    expect(videoModels.length).toBeGreaterThanOrEqual(3)
    expect(videoModels.every((m) => m.verified === false)).toBe(true)
    expect(audioModels.length).toBeGreaterThanOrEqual(2)
    expect(audioModels.every((m) => m.verified === false)).toBe(true)
    expect(sanitized.assignments.image).toBe('p-gem-text::gemini-3.1-flash-image')
    expect(sanitized.assignments.video).toBe('p-gem-text::veo-3.1-generate-preview')
    expect(sanitized.assignments.audio).toBe('p-gem-text::lyria-3-clip-preview')
  })

  it('preserves pinned assignments without overwriting them', () => {
    const input: ProviderRegistry = {
      profiles: [
        {
          id: 'p-gem',
          kind: 'gemini',
          name: 'Google Gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          status: 'connected',
          models: [
            { id: 'gemini-3.1-flash-image', name: 'Nano Banana 2', capabilities: ['image'] },
            { id: 'gemini-3-pro-image', name: 'Nano Banana Pro', capabilities: ['image'] },
          ],
        },
      ],
      assignments: { image: 'p-gem::gemini-3-pro-image' },
      pinnedAssignments: { image: true },
    }

    const sanitized = sanitizeAndAutoAssignRegistry(input)
    expect(sanitized.assignments.image).toBe('p-gem::gemini-3-pro-image')
    expect(sanitized.pinnedAssignments?.image).toBe(true)
  })

  it('returns an empty registry when localStorage contains corrupted JSON', () => {
    window.localStorage.setItem(PROVIDER_REGISTRY_KEY, '{broken json')
    expect(readProviderRegistry()).toEqual({ profiles: [], assignments: {} })
  })

  it('validates fallbackAssignments and drops invalid or duplicate fallbacks', () => {
    const input: ProviderRegistry = {
      profiles: [
        {
          id: 'p-gem',
          kind: 'gemini',
          name: 'Google (Gemini)',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          status: 'connected',
          models: [
            { id: 'gemini-3.1-flash-image', name: 'Nano Banana 2', capabilities: ['image'] },
            { id: 'imagen-4.0-generate-001', name: 'Imagen 4', capabilities: ['image'] },
          ],
        },
      ],
      assignments: { image: 'p-gem::gemini-3.1-flash-image' },
      fallbackAssignments: {
        image: 'p-gem::imagen-4.0-generate-001',
        text: 'p-gem::nonexistent',
      },
    }

    const sanitized = sanitizeAndAutoAssignRegistry(input)
    expect(sanitized.fallbackAssignments?.image).toBe('p-gem::imagen-4.0-generate-001')
    expect(sanitized.fallbackAssignments?.text).toBeUndefined()
  })

  it('derives model badges and discovery summaries accurately', () => {
    expect(getModelBadge({ id: 'gemini-3.1-flash-image', name: 'Nano Banana 2', capabilities: ['image'] })).toBe('recommended')
    expect(getModelBadge({ id: 'gemini-3.1-flash-image', name: 'Nano Banana 2', capabilities: ['image'], verified: false })).toBe('unverified')
    expect(getModelBadge({ id: 'gemini-2.5-flash-image', name: 'Nano Banana', capabilities: ['image'] })).toBe('legacy')
    expect(getModelBadge({ id: 'gemini-2.5-flash-preview-tts', name: 'TTS', capabilities: ['voice'] })).toBe('preview')

    const summary = summarizeDiscoveredModels([
      { id: 'm1', name: 'M1', capabilities: ['text'] },
      { id: 'm2', name: 'M2', capabilities: ['image'] },
      { id: 'm3', name: 'M3', capabilities: ['video'] },
    ])
    expect(summary).toBe('3 modelos (1 texto · 1 imagen · 1 video)')
  })

  it('detects quota/429 errors and orders fallback candidates with user fallback first', () => {
    expect(isQuotaOrModelUnavailableError(new Error('You exceeded your current quota (429)'))).toBe(true)
    expect(isQuotaOrModelUnavailableError('Límite de uso alcanzado o cuota agotada.')).toBe(true)
    expect(isQuotaOrModelUnavailableError('Invalid JSON syntax')).toBe(false)

    const registry: ProviderRegistry = {
      profiles: [
        {
          id: 'p-gem',
          kind: 'gemini',
          name: 'Google Gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          status: 'connected',
          models: [
            { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', capabilities: ['text'] },
            { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', capabilities: ['text'] },
            { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite', capabilities: ['text'] },
          ],
        },
      ],
      assignments: { text: 'p-gem::gemini-3.8-flash' },
      fallbackAssignments: { text: 'p-gem::gemini-2.5-flash-lite' },
    }

    const candidates = resolveFallbackCandidates(registry, 'text', 'p-gem::gemini-3.8-flash', 2)
    expect(candidates.map((c) => c.model.id)).toEqual(['gemini-2.5-flash-lite', 'gemini-2.5-flash'])
  })
})
