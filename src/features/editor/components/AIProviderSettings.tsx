import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clapperboard,
  Cpu,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Mic2,
  Music2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { t } from '../../../shared/i18n/locale'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Card, CardContent } from '../../../shared/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../shared/ui/dialog'
import { Input } from '../../../shared/ui/input'
import { ProviderLogo } from '../../../shared/ui/provider-logos'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { SearchableSelect } from '../../../shared/ui/searchable-select'
import { Spinner } from '../../../shared/ui/spinner'
import { toast } from '../../../shared/ui/toast-service'
import { invoke, isTauri } from '@tauri-apps/api/core'
import {
  AI_TASKS,
  PROVIDER_ALLOWED_CAPABILITIES,
  discoverModels,
  forgetSessionKey,
  getModelBadge,
  getSessionKey,
  hasSessionKey,
  makeProviderId,
  providerKinds,
  readProviderRegistry,
  sanitizeAndAutoAssignRegistry,
  setSessionKey,
  summarizeDiscoveredModels,
  writeProviderRegistry,
  type AIModel,
  type AITask,
  type ModelBadgeKind,
  type ModelCapability,
  type ProviderKind,
  type ProviderProfile,
  type ProviderRegistry,
} from '../services/ai-provider-registry'
import { AI_PREFS_EVENT, AI_PREFS_KEY } from '../services/ai-preferences'

const taskNames: Record<AITask, [string, string]> = {
  text: ['Guion y análisis', 'Script and analysis'],
  image: ['Imágenes', 'Images'],
  video: ['Video', 'Video'],
  voice: ['Voz y narración', 'Voice and narration'],
  audio: ['Música y efectos', 'Music and effects'],
}

const taskIcons: Record<AITask, typeof FileText> = {
  text: FileText,
  image: ImageIcon,
  video: Clapperboard,
  voice: Mic2,
  audio: Music2,
}

const recommendedKindForTask: Record<AITask, ProviderKind> = {
  text: 'gemini',
  image: 'gemini',
  video: 'gemini',
  voice: 'elevenlabs',
  audio: 'elevenlabs',
}

const capabilityNames: Record<ModelCapability, [string, string]> = {
  text: ['Texto', 'Text'],
  image: ['Imagen', 'Image'],
  video: ['Video', 'Video'],
  voice: ['Voz', 'Speech'],
  audio: ['Audio', 'Audio'],
  transcription: ['Transcripción', 'Transcription'],
}

const taskCapability: Record<AITask, ModelCapability> = {
  text: 'text',
  image: 'image',
  video: 'video',
  voice: 'voice',
  audio: 'audio',
}

const localProviderPresets = [
  { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', detail: 'Modelos locales con Ollama', kind: 'compatible' as ProviderKind },
  { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', detail: 'Servidor local OpenAI compatible', kind: 'compatible' as ProviderKind },
  { name: 'ComfyUI / Wan Local', baseUrl: 'http://localhost:8188', detail: 'Servidor local de video (Wan 2.1, LTX-Video)', kind: 'video_local' as ProviderKind },
  { name: 'Video API Local', baseUrl: 'http://localhost:8000/v1', detail: 'Endpoint local /videos/generations', kind: 'video_local' as ProviderKind },
]

const multimodalCatalog: {
  kind: ProviderKind
  title: string
  subtitle: [string, string]
  tags: AITask[]
  local?: boolean
}[] = [
  { kind: 'gemini', title: 'Google (Gemini)', subtitle: ['Texto, Nano Banana, voz, música y Veo', 'Text, Nano Banana, voice, music & Veo'], tags: ['text', 'image', 'voice', 'audio', 'video'] },
  { kind: 'pollinations', title: 'Pollinations (Gratis · FLUX)', subtitle: ['Imágenes gratis sin tarjeta ni API key', 'Free FLUX images, no card or key'], tags: ['image'] },
  { kind: 'cloudflare', title: 'Cloudflare Workers AI (Gratis)', subtitle: ['FLUX.1 Schnell gratis diario', 'Free daily FLUX.1 Schnell'], tags: ['image'] },
  { kind: 'huggingface', title: 'Hugging Face (Gratis)', subtitle: ['FLUX.1 Schnell y SDXL con token gratis', 'FLUX.1 Schnell & SDXL free token'], tags: ['image'] },
  { kind: 'openrouter', title: 'OpenRouter · Multimodal', subtitle: ['Texto e imágenes (Nano Banana / FLUX)', 'Text & images (Nano Banana / FLUX)'], tags: ['text', 'image'] },
  { kind: 'fal', title: 'Fal.ai (Kling · Wan · Luma)', subtitle: ['Video e imágenes en nube', 'Cloud video & image'], tags: ['video', 'image'] },
  { kind: 'runway', title: 'Runway Gen-4', subtitle: ['Video cinematográfico', 'Cinematic video'], tags: ['video'] },
  { kind: 'video_local', title: 'Video Local (Wan / LTX)', subtitle: ['ComfyUI o servidor local', 'ComfyUI or local server'], tags: ['video'], local: true },
  { kind: 'elevenlabs', title: 'ElevenLabs', subtitle: ['Voz neural y efectos SFX', 'Neural voice & SFX'], tags: ['voice', 'audio'] },
  { kind: 'openai', title: 'OpenAI', subtitle: ['GPT, imágenes y voz', 'GPT, images & voice'], tags: ['text', 'image', 'voice'] },
  { kind: 'anthropic', title: 'Anthropic · Claude', subtitle: ['Guion y análisis avanzado', 'Advanced script & analysis'], tags: ['text'] },
  { kind: 'compatible', title: 'IA Local (LM Studio / Ollama)', subtitle: ['Guion y análisis local', 'Local script & analysis'], tags: ['text'], local: true },
]

function renderModelBadge(badge: ModelBadgeKind | null) {
  if (!badge) return null
  switch (badge) {
    case 'recommended':
      return (
        <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 px-1 py-0 text-[8.5px] text-emerald-500">
          {t('Recomendado', 'Recommended')}
        </Badge>
      )
    case 'unverified':
      return (
        <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 px-1 py-0 text-[8.5px] text-amber-500">
          {t('Sin verificar', 'Unverified')}
        </Badge>
      )
    case 'legacy':
      return (
        <Badge variant="secondary" className="px-1 py-0 text-[8.5px] text-muted-foreground">
          Legacy
        </Badge>
      )
    case 'preview':
      return (
        <Badge variant="outline" className="border-sky-500/35 bg-sky-500/10 px-1 py-0 text-[8.5px] text-sky-400">
          Preview
        </Badge>
      )
  }
}

function isProfileStale(lastChecked?: string): boolean {
  if (!lastChecked) return true
  const ms = Date.now() - new Date(lastChecked).getTime()
  return Number.isFinite(ms) && ms > 7 * 24 * 60 * 60 * 1000
}

const UNASSIGNED_VALUE = '__unassigned__'
const modelKey = (providerId: string, modelId: string) => `${providerId}::${modelId}`
const splitModelKey = (value: string) => {
  const index = value.indexOf('::')
  return index < 0 ? ['', ''] : [value.slice(0, index), value.slice(index + 2)]
}
const compatibleWith = (profiles: ProviderProfile[], task: AITask, value: string) => {
  const [profileId, modelId] = splitModelKey(value)
  return profiles.find((profile) => profile.id === profileId)?.models.find((model) => model.id === modelId)?.capabilities.includes(taskCapability[task]) ?? false
}

export function AIProviderSettings() {
  const [registry, setRegistry] = useState<ProviderRegistry>(readProviderRegistry)
  const [editing, setEditing] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [kind, setKind] = useState<ProviderKind>('gemini')
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState('https://generativelanguage.googleapis.com/v1beta')
  const [apiKey, setApiKey] = useState('')
  const [loadedModels, setLoadedModels] = useState<AIModel[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [catalogOpen, setCatalogOpen] = useState(() => readProviderRegistry().profiles.length === 0)
  const [catalogFilter, setCatalogFilter] = useState<'all' | AITask | 'local'>('all')
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({})
  const [modelSearchByProvider, setModelSearchByProvider] = useState<Record<string, string>>({})
  const [modelCapFilterByProvider, setModelCapFilterByProvider] = useState<Record<string, 'all' | AITask>>({})
  const [refreshingId, setRefreshingId] = useState<string | null>(null)
  const selectedKind = providerKinds.find((provider) => provider.id === kind) ?? providerKinds[0]

  const filteredCatalog = useMemo(() => {
    if (catalogFilter === 'all') return multimodalCatalog
    if (catalogFilter === 'local') return multimodalCatalog.filter((item) => item.local)
    return multimodalCatalog.filter((item) => item.tags.includes(catalogFilter))
  }, [catalogFilter])

  const toggleProviderModels = (profileId: string) => {
    setExpandedProviders((prev) => ({ ...prev, [profileId]: !prev[profileId] }))
  }

  useEffect(() => {
    if (!isTauri()) return
    let active = true
    const initialProfiles = readProviderRegistry().profiles
    void Promise.all(initialProfiles.map(async (profile) => {
      try { return [profile.id, await invoke<boolean>('provider_api_key_configured', { profileId: profile.id })] as const }
      catch { return [profile.id, undefined] as const }
    })).then((statuses) => {
      if (!active) return
      const statusById = new Map(statuses)
      setRegistry((current) => ({
        ...current,
        profiles: current.profiles.map((profile) => statusById.has(profile.id) && statusById.get(profile.id) !== undefined
          ? { ...profile, keyConfigured: statusById.get(profile.id) }
          : profile),
      }))
    })
    return () => { active = false }
  }, [])

  const modelOptions = useMemo(() => registry.profiles.flatMap((profile) => profile.models.map((model) => {
    const badgeKind = getModelBadge(model)
    const badgeLabel =
      badgeKind === 'recommended'
        ? t('Recomendado', 'Recommended')
        : badgeKind === 'unverified'
          ? t('Sin verificar', 'Unverified')
          : badgeKind === 'legacy'
            ? 'Legacy'
            : badgeKind === 'preview'
              ? 'Preview'
              : undefined
    return {
      value: modelKey(profile.id, model.id),
      label: `${profile.name} · ${model.name}`,
      sublabel: model.id,
      badge: badgeLabel,
      icon: <ProviderLogo kind={profile.kind} size={13} />,
    }
  })), [registry.profiles])

  const commit = (next: ProviderRegistry) => {
    try {
      const sanitized = sanitizeAndAutoAssignRegistry(next)
      writeProviderRegistry(sanitized)
      setRegistry(sanitized)
      try { window.localStorage.setItem(AI_PREFS_KEY, JSON.stringify(sanitized.assignments)) } catch { /* registry remains source of truth */ }
      window.dispatchEvent(new CustomEvent(AI_PREFS_EVENT))
      setNotice(t('Configuración guardada en este equipo.', 'Configuration saved on this device.'))
      window.setTimeout(() => setNotice(''), 2800)
      return true
    } catch {
      setError(t('No se pudo guardar la configuración local.', 'Could not save the local configuration.'))
      return false
    }
  }

  const openQuickConnect = (nextKind: ProviderKind) => {
    const provider = providerKinds.find((item) => item.id === nextKind) ?? providerKinds[0]
    setEditingId(null)
    setKind(nextKind)
    setBaseUrl(provider.defaultUrl)
    setName(nextKind === 'compatible' ? 'LM Studio' : provider.name)
    setApiKey('')
    setLoadedModels([])
    setError('')
    setNotice('')
    setEditing(true)
  }

  const startNew = () => openQuickConnect('gemini')

  const startEdit = (profile: ProviderProfile) => {
    setEditingId(profile.id)
    setKind(profile.kind)
    setName(profile.name)
    setBaseUrl(profile.baseUrl)
    setApiKey('')
    setLoadedModels(profile.models)
    setError('')
    setNotice('')
    setEditing(true)
  }

  const cancelEdit = () => {
    if (editingId && (apiKey || !registry.profiles.some((profile) => profile.id === editingId))) forgetSessionKey(editingId)
    setEditing(false)
  }

  const chooseKind = (nextKind: ProviderKind) => {
    if (editingId && !registry.profiles.some((profile) => profile.id === editingId)) {
      forgetSessionKey(editingId)
      setEditingId(null)
    }
    setKind(nextKind)
    const provider = providerKinds.find((item) => item.id === nextKind) ?? providerKinds[0]
    setBaseUrl(provider.defaultUrl)
    setName(nextKind === 'compatible' ? 'Ollama' : provider.name)
    setLoadedModels([])
  }

  const loadModels = async () => {
    setError('')
    setNotice('')
    const savedProfile = editingId ? registry.profiles.find((profile) => profile.id === editingId) : undefined
    const endpointChanged = savedProfile && (savedProfile.kind !== kind || savedProfile.baseUrl.replace(/\/+$/, '') !== baseUrl.replace(/\/+$/, ''))
    if (selectedKind.keyRequired && !apiKey && !(editingId && (hasSessionKey(editingId) || (isTauri() && !endpointChanged)))) {
      setError(t('Escribe la clave API antes de consultar los modelos.', 'Enter the API key before loading models.'))
      return
    }
    if (endpointChanged && !apiKey && (savedProfile?.keyConfigured || (editingId && hasSessionKey(editingId)))) {
      setError(t('La URL cambió. Vuelve a escribir la clave para no enviar la credencial guardada a otro servidor.', 'The URL changed. Re-enter the key so the saved credential is not sent to a different server.'))
      return
    }
    try { new URL(baseUrl) } catch {
      setError(t('La URL base no es válida.', 'The base URL is invalid.'))
      return
    }
    setLoading(true)
    const id = editingId ?? makeProviderId()
    try {
      const models = await discoverModels({ id, kind, baseUrl }, apiKey || (editingId ? getSessionKey(editingId) : ''))
      if (!models.length) {
        setLoadedModels([])
        setError(t('El proveedor respondió, pero no devolvió modelos.', 'The provider responded but returned no models.'))
      } else {
        setEditingId(id)
        setLoadedModels(models)
        if (apiKey) setSessionKey(id, apiKey)
        const summary = summarizeDiscoveredModels(models)
        setNotice(t(`Encontré ${summary}. Revisa sus capacidades y guarda el proveedor.`, `Found ${summary}. Review capabilities and save the provider.`))
      }
    } catch (reason) {
      setLoadedModels([])
      const message = typeof reason === 'string'
        ? reason
        : reason instanceof Error && reason.name === 'TypeError'
          ? t('No se pudo conectar desde el navegador. Usa Tauri de escritorio para consultar el catálogo sin restricciones CORS.', 'The browser could not connect. Use the Tauri desktop build to load models without CORS restrictions.')
          : reason instanceof Error && reason.name === 'TimeoutError'
            ? t('El proveedor tardó demasiado en responder.', 'The provider took too long to respond.')
            : t('No se pudieron cargar los modelos. Verifica la clave, la URL y los permisos de la cuenta.', 'Could not load models. Check the key, URL, and account permissions.')
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  const toggleCapability = (modelId: string, capability: ModelCapability) => {
    setLoadedModels((models) => models.map((model) => model.id !== modelId ? model : {
      ...model,
      capabilities: model.capabilities.includes(capability)
        ? model.capabilities.filter((item) => item !== capability)
        : [...model.capabilities, capability],
    }))
  }

  const saveProvider = async () => {
    const id = editingId ?? makeProviderId()
    if (isTauri() && apiKey) {
      try { await invoke('store_provider_api_key', { profileId: id, apiKey }) }
      catch (reason) {
        setError(typeof reason === 'string' ? reason : t('No se pudo guardar la clave en el llavero de Windows.', 'Could not store the key in the Windows Credential Manager.'))
        return
      }
    }
    const previousProfile = registry.profiles.find((item) => item.id === id)
    const profile: ProviderProfile = {
      id,
      kind,
      name: name.trim() || selectedKind.name,
      baseUrl: baseUrl.replace(/\/+$/, ''),
      status: 'connected',
      models: loadedModels,
      keyConfigured: isTauri() ? Boolean(apiKey || previousProfile?.keyConfigured || (editingId && selectedKind.keyRequired)) : false,
      lastChecked: new Date().toISOString(),
    }
    const profiles = [...registry.profiles.filter((item) => item.id !== id), profile]
    const assignments = { ...registry.assignments }
    for (const task of AI_TASKS) {
      if (assignments[task] && compatibleWith(profiles, task, assignments[task])) continue
      delete assignments[task]
      const model = loadedModels.find((item) => item.capabilities.includes(taskCapability[task]))
      if (model) assignments[task] = modelKey(id, model.id)
    }
    if (apiKey) setSessionKey(id, apiKey)
    if (commit({ profiles, assignments })) {
      if (isTauri() && apiKey) forgetSessionKey(id)
      setEditing(false)
      toast.success(t('Proveedor guardado', 'Provider saved'), {
        description: `${profile.name} · ${t(`${loadedModels.length} modelos`, `${loadedModels.length} models`)}`,
      })
    }
  }

  const removeProvider = async (profile: ProviderProfile) => {
    if (isTauri()) {
      try { await invoke('delete_provider_api_key', { profileId: profile.id }) }
      catch (reason) {
        setError(typeof reason === 'string' ? reason : t('No se pudo quitar la clave del llavero.', 'Could not remove the key from the system credential store.'))
        return
      }
    }
    forgetSessionKey(profile.id)
    const assignments = { ...registry.assignments }
    for (const task of AI_TASKS) if (splitModelKey(assignments[task] ?? '')[0] === profile.id) delete assignments[task]
    if (commit({ profiles: registry.profiles.filter((item) => item.id !== profile.id), assignments })) {
      toast.info(t('Proveedor eliminado', 'Provider removed'), { description: profile.name })
    }
  }

  const updateTask = (task: AITask, value: string) => {
    const nextAssignments = { ...registry.assignments }
    const nextPinned = { ...(registry.pinnedAssignments ?? {}) }
    if (!value || value === UNASSIGNED_VALUE) {
      delete nextAssignments[task]
      delete nextPinned[task]
    } else {
      nextAssignments[task] = value
      nextPinned[task] = true
    }
    commit({ ...registry, assignments: nextAssignments, pinnedAssignments: nextPinned })
  }

  const updateFallbackTask = (task: AITask, value: string) => {
    const nextFallbacks = { ...(registry.fallbackAssignments ?? {}) }
    if (!value || value === UNASSIGNED_VALUE) {
      delete nextFallbacks[task]
    } else {
      nextFallbacks[task] = value
    }
    commit({ ...registry, fallbackAssignments: nextFallbacks })
  }

  const testAndRefreshProvider = async (profile: ProviderProfile) => {
    if (refreshingId) return
    setRefreshingId(profile.id)
    setError('')
    try {
      const freshModels = await discoverModels(
        { id: profile.id, kind: profile.kind, baseUrl: profile.baseUrl },
        getSessionKey(profile.id),
      )
      if (!freshModels.length) {
        toast.warning(t('Conexión activa pero sin modelos devueltos', 'Connected but no models returned'), {
          description: profile.name,
        })
        return
      }
      const nextProfiles = registry.profiles.map((p) =>
        p.id === profile.id
          ? { ...p, status: 'connected' as const, models: freshModels, lastChecked: new Date().toISOString(), error: undefined }
          : p,
      )
      const prevAssigned = Object.entries(registry.assignments).filter(([, val]) => splitModelKey(val)[0] === profile.id)
      const missingAssigned = prevAssigned.filter(([, val]) => {
        const [, mId] = splitModelKey(val)
        return !freshModels.some((m) => m.id === mId)
      })
      commit({ ...registry, profiles: nextProfiles })
      const summary = summarizeDiscoveredModels(freshModels)
      if (missingAssigned.length > 0) {
        toast.warning(t('Un modelo asignado ya no aparece en el catálogo; se sugirió un reemplazo.', 'An assigned model disappeared from the catalog; a replacement was suggested.'), {
          description: `${profile.name} · ${summary}`,
        })
      } else {
        toast.success(t('Conexión verificada y catálogo actualizado', 'Connection verified & catalog refreshed'), {
          description: `${profile.name} · ${summary}`,
        })
      }
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason)
      const nextProfiles = registry.profiles.map((p) =>
        p.id === profile.id ? { ...p, status: 'error' as const, error: msg } : p,
      )
      commit({ ...registry, profiles: nextProfiles })
      toast.error(t('Error al probar la conexión', 'Connection test failed'), { description: msg })
    } finally {
      setRefreshingId(null)
    }
  }

  const patchModelCapabilities = (profileId: string, modelId: string, capability: ModelCapability) => {
    const profiles = registry.profiles.map((profile) => profile.id !== profileId ? profile : {
      ...profile,
      models: profile.models.map((model) => model.id !== modelId ? model : {
        ...model,
        capabilities: model.capabilities.includes(capability)
          ? model.capabilities.filter((item) => item !== capability)
          : [...model.capabilities, capability],
      }),
    })
    const assignments = { ...registry.assignments }
    for (const task of AI_TASKS) if (assignments[task] && !compatibleWith(profiles, task, assignments[task])) delete assignments[task]
    commit({ profiles, assignments })
  }

  const assignmentIsCompatible = (task: AITask, value: string) => compatibleWith(registry.profiles, task, value)

  return (
    <div className="flex flex-col gap-6 text-foreground">
      <header className="flex items-start justify-between gap-3 pr-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{t('Proveedores de IA', 'AI providers')}</h1>
          <p className="text-xs text-muted-foreground">
            {t('Conecta servicios de texto, imagen, video y audio (nube o locales) y asigna cada tarea.', 'Connect text, image, video, and audio services (cloud or local) and assign each task.')}
          </p>
        </div>
        <Button type="button" variant="primary" size="default" onClick={startNew} className="shrink-0 gap-1.5 rounded-lg">
          <Plus size={14} />
          {t('Agregar proveedor', 'Add provider')}
        </Button>
      </header>

      {/* Multimodal Quick-Connect Hub (Collapsible + Filter Select) */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setCatalogOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            {catalogOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span>{t('Catálogo de proveedores (Video · Imagen · Voz · Audio · Texto)', 'Provider catalog (Video · Image · Voice · Audio · Text)')}</span>
          </button>

          {catalogOpen && (
            <Select value={catalogFilter} onValueChange={(v) => setCatalogFilter(v as 'all' | AITask | 'local')}>
              <SelectTrigger aria-label={t('Filtrar catálogo', 'Filter catalog')} className="h-7 min-w-[130px] rounded-lg px-2 text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('Todas las capacidades', 'All capabilities')}</SelectItem>
                <SelectItem value="video">{t('Solo Video', 'Video only')}</SelectItem>
                <SelectItem value="image">{t('Solo Imágenes', 'Images only')}</SelectItem>
                <SelectItem value="voice">{t('Solo Voz', 'Voice only')}</SelectItem>
                <SelectItem value="audio">{t('Solo Audio / SFX', 'Audio / SFX only')}</SelectItem>
                <SelectItem value="text">{t('Solo Guion / Texto', 'Text / Script only')}</SelectItem>
                <SelectItem value="local">{t('Solo Locales', 'Local only')}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        {catalogOpen && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {filteredCatalog.map((item) => {
              const connected = registry.profiles.some((p) => p.kind === item.kind)
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => openQuickConnect(item.kind)}
                  className="group flex flex-col justify-between gap-2 rounded-xl border border-border/80 bg-card p-3 text-left transition-all hover:border-primary/50 hover:bg-secondary/40 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-secondary/50 text-foreground">
                        <ProviderLogo kind={item.kind} size={18} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary">
                          {item.title}
                        </div>
                        <div className="truncate text-[10.5px] text-muted-foreground">
                          {t(...item.subtitle)}
                        </div>
                      </div>
                    </div>
                    {connected ? (
                      <Badge variant="outline" className="shrink-0 border-emerald-500/35 bg-emerald-500/12 text-[9px] text-emerald-500">
                        <Check size={10} className="mr-0.5" />
                        {t('Activo', 'Active')}
                      </Badge>
                    ) : item.local ? (
                      <Badge variant="secondary" className="shrink-0 text-[9px]">
                        LOCAL
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="shrink-0 text-[9px] text-muted-foreground">
                        API
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {item.tags.map((tag) => {
                      const Icon = taskIcons[tag]
                      return (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-secondary/50 px-1.5 py-0.5 text-[9.5px] font-medium text-foreground/85"
                        >
                          <Icon size={10} className="text-primary" />
                          {t(...capabilityNames[tag])}
                        </span>
                      )
                    })}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Connected Providers */}
      <section className="flex flex-col gap-3 border-t border-border/70 pt-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t('Proveedores conectados', 'Connected providers')}</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {t('Activa o ajusta las capacidades (Texto, Imagen, Video, Voz, Audio) de cada modelo.', 'Toggle capabilities (Text, Image, Video, Voice, Audio) for each model.')}
          </p>
        </div>

        {!registry.profiles.length ? (
          <Card className="border-dashed border-border/80 bg-secondary/20">
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/12 text-primary">
                  <Cpu size={16} />
                </span>
                <div>
                  <strong className="block text-xs font-semibold text-foreground">{t('Ningún proveedor conectado aún', 'No providers connected yet')}</strong>
                  <p className="m-0 mt-0.5 text-[11px] text-muted-foreground">
                    {t('Elige una tarjeta arriba para conectar Video, Imagen, Voz, Audio o Texto.', 'Pick any card above to connect Video, Image, Voice, Audio, or Text.')}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Button type="button" variant="primary" size="sm" onClick={() => openQuickConnect('gemini')} className="gap-1">
                  <Sparkles size={13} />
                  {t('Conectar Google', 'Connect Google')}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => openQuickConnect('compatible')}>
                  {t('IA Local', 'Local AI')}
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-2.5">
            {registry.profiles.map((profile) => {
              const supported = AI_TASKS.filter((task) => profile.models.some((m) => m.capabilities.includes(task)))
              const modelsOpen = Boolean(expandedProviders[profile.id])
              const stale = isProfileStale(profile.lastChecked)
              const dotClass =
                profile.status === 'error'
                  ? 'bg-destructive'
                  : stale || profile.status === 'pending'
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
              const searchQuery = (modelSearchByProvider[profile.id] ?? '').trim().toLowerCase()
              const capFilter = modelCapFilterByProvider[profile.id] ?? 'all'
              const visibleModels = profile.models.filter((m) => {
                if (capFilter !== 'all' && !m.capabilities.includes(capFilter)) return false
                if (!searchQuery) return true
                return m.name.toLowerCase().includes(searchQuery) || m.id.toLowerCase().includes(searchQuery)
              })
              const isRefreshing = refreshingId === profile.id
              return (
                <Card key={profile.id} className="gap-2.5 border-border/80 bg-card p-3.5 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-secondary/50 text-foreground">
                        <ProviderLogo kind={profile.kind} size={18} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`inline-block size-2 shrink-0 rounded-full ${dotClass}`} title={profile.status === 'error' ? profile.error : stale ? t('Más de 7 días sin actualizar', 'Stale (>7 days)') : t('Conectado', 'Connected')} />
                          <strong className="text-xs font-semibold text-foreground">{profile.name}</strong>
                          <Badge variant="outline" className="gap-1 border-emerald-500/35 bg-emerald-500/10 text-[9.5px] text-emerald-500">
                            <Check size={10} />
                            {profile.keyConfigured ? t('Clave en llavero', 'Key in vault') : t('Catálogo cargado', 'Catalog loaded')}
                          </Badge>
                          {supported.map((cap) => (
                            <Badge key={cap} variant="secondary" className="text-[9px]">
                              {t(...capabilityNames[cap])}
                            </Badge>
                          ))}
                        </div>
                        <p className="m-0 mt-1 truncate text-[10.5px] text-muted-foreground">
                          {providerKinds.find((item) => item.id === profile.kind)?.name} · {summarizeDiscoveredModels(profile.models)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={isRefreshing}
                        onClick={() => void testAndRefreshProvider(profile)}
                        title={t('Probar conexión y actualizar modelos', 'Test connection and refresh models')}
                        className="gap-1 text-[10.5px]"
                      >
                        <RefreshCw size={11} className={isRefreshing ? 'animate-spin' : ''} />
                        {isRefreshing ? t('Probando…', 'Testing…') : t('Probar', 'Test')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => toggleProviderModels(profile.id)}
                        className="gap-1 text-[10.5px]"
                      >
                        {modelsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        {modelsOpen ? t('Ocultar', 'Hide') : t('Modelos', 'Models')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        title={t('Editar clave y URL', 'Edit key and URL')}
                        aria-label={t('Editar proveedor', 'Edit provider')}
                        onClick={() => startEdit(profile)}
                      >
                        <KeyRound size={13} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        title={t('Eliminar proveedor', 'Remove provider')}
                        aria-label={t('Eliminar proveedor', 'Remove provider')}
                        onClick={() => void removeProvider(profile)}
                        className="hover:bg-destructive/15 hover:text-destructive"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>

                  {modelsOpen && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative min-w-[150px] flex-1">
                          <Search size={11} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            value={modelSearchByProvider[profile.id] ?? ''}
                            onChange={(e) =>
                              setModelSearchByProvider((prev) => ({ ...prev, [profile.id]: e.target.value }))
                            }
                            placeholder={t('Buscar modelo…', 'Search model…')}
                            aria-label={t('Buscar modelo', 'Search model')}
                            className="h-7 pl-6 text-[10.5px]"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {(['all', ...supported] as const).map((cap) => (
                            <button
                              key={cap}
                              type="button"
                              aria-pressed={capFilter === cap}
                              onClick={() =>
                                setModelCapFilterByProvider((prev) => ({ ...prev, [profile.id]: cap }))
                              }
                              className={`rounded-full border px-2 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                                capFilter === cap
                                  ? 'border-primary/45 bg-primary/15 text-primary'
                                  : 'border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {cap === 'all' ? t('Todos', 'All') : t(...capabilityNames[cap])}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="max-h-52 overflow-auto rounded-lg border border-border/70 bg-secondary/20">
                        {visibleModels.slice(0, 60).map((model) => {
                          const badge = getModelBadge(model)
                          return (
                            <div
                              key={model.id}
                              className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 px-2.5 py-2 last:border-0"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-[11px] font-medium text-foreground" title={model.name}>
                                    {model.name}
                                  </span>
                                  {renderModelBadge(badge)}
                                </div>
                                {model.name !== model.id && (
                                  <span className="block truncate font-mono text-[9.5px] text-muted-foreground" title={model.id}>
                                    {model.id}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {AI_TASKS.filter((capability) =>
                                  (PROVIDER_ALLOWED_CAPABILITIES[profile.kind] ?? AI_TASKS).includes(capability),
                                ).map((capability) => {
                                  const active = model.capabilities.includes(capability)
                                  return (
                                    <button
                                      key={capability}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() => patchModelCapabilities(profile.id, model.id, capability)}
                                      className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                                        active
                                          ? 'border-primary/45 bg-primary/15 text-primary'
                                          : 'border-border/70 bg-card text-muted-foreground hover:border-border hover:text-foreground'
                                      }`}
                                    >
                                      {t(...capabilityNames[capability])}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })}
                        {visibleModels.length === 0 && (
                          <p className="m-0 px-2.5 py-3 text-center text-[10.5px] text-muted-foreground">
                            {t('No hay modelos que coincidan con este filtro.', 'No models match this filter.')}
                          </p>
                        )}
                        {visibleModels.length > 60 && (
                          <p className="m-0 px-2.5 py-1.5 text-[10px] text-muted-foreground">
                            {t(`Se muestran 60 de ${visibleModels.length}. Usa el buscador para filtrar.`, `Showing 60 of ${visibleModels.length}. Use search to filter.`)}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </Card>
              )
            })}
          </div>
        )}
      </section>

      {/* Model per task (Text, Image, Video, Voice, Audio) */}
      <section className="flex flex-col gap-3 border-t border-border/70 pt-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t('Modelo por tarea', 'Model per task')}</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {t('Asigna qué modelo ejecuta guion, imágenes, video largo, voz y efectos sonoros.', 'Assign which model handles scripts, images, long-form video, voice, and sound effects.')}
          </p>
        </div>

        <Card className="divide-y divide-border/60 border-border/80 bg-card p-0 shadow-xs">
          {AI_TASKS.map((task) => {
            const Icon = taskIcons[task]
            const value = registry.assignments[task] ?? ''
            const fallbackValue = registry.fallbackAssignments?.[task] ?? ''
            const options = modelOptions.filter((option) => assignmentIsCompatible(task, option.value))
            const fallbackOptions = options.filter((option) => option.value !== value)
            return (
              <div key={task} className="space-y-1.5 px-3.5 py-2.5">
                <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(145px,.85fr)_minmax(0,1.4fr)]">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-md border ${value ? 'border-primary/30 bg-primary/12 text-primary' : 'border-border bg-secondary text-muted-foreground'}`}>
                      <Icon size={12} />
                    </span>
                    <span className="text-xs font-medium text-foreground">{t(...taskNames[task])}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <SearchableSelect
                      value={value || UNASSIGNED_VALUE}
                      onValueChange={(next) => updateTask(task, next)}
                      ariaLabel={t(...taskNames[task])}
                      placeholder={t('Sin asignar', 'Unassigned')}
                      className="flex-1 min-w-0"
                      options={[
                        { value: UNASSIGNED_VALUE, label: t('Sin asignar', 'Unassigned') },
                        ...options,
                      ]}
                    />

                    {options.length === 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => openQuickConnect(recommendedKindForTask[task])}
                        className="h-8 shrink-0 gap-1 rounded-lg px-2.5 text-[10.5px]"
                      >
                        <Plus size={11} />
                        {t('Conectar', 'Connect')}
                      </Button>
                    )}
                  </div>
                </div>

                {value && fallbackOptions.length > 0 && (
                  <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(145px,.85fr)_minmax(0,1.4fr)]">
                    <span className="pl-8 text-[10px] text-muted-foreground">
                      {t('Respaldo automático', 'Fallback model')}
                    </span>
                    <SearchableSelect
                      value={fallbackValue || UNASSIGNED_VALUE}
                      onValueChange={(next) => updateFallbackTask(task, next)}
                      ariaLabel={`${t('Respaldo', 'Fallback')} ${t(...taskNames[task])}`}
                      placeholder={t('Sin respaldo', 'No fallback')}
                      triggerClassName="h-7 text-[11px] text-muted-foreground"
                      options={[
                        { value: UNASSIGNED_VALUE, label: t('Sin respaldo', 'No fallback') },
                        ...fallbackOptions,
                      ]}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </Card>
      </section>

      {(notice || error) && (
        <div
          role={error ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[11px] ${
            error
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300'
              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
          }`}
        >
          {error ? <CircleAlert size={14} className="mt-0.5 shrink-0" /> : <Check size={14} className="mt-0.5 shrink-0" />}
          <span>{error || notice}</span>
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-secondary/30 p-3 text-[11px] text-muted-foreground">
        <KeyRound size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <p className="m-0 leading-relaxed">
          {isTauri()
            ? t('Las claves se guardan en el llavero de Windows. Los modelos y asignaciones permanecen en este equipo; al quitar un proveedor también se elimina su credencial.', 'Keys are stored in the Windows Credential Manager. Models and assignments stay on this device; removing a provider also removes its credential.')
            : t('En la vista web las claves solo duran esta sesión. Usa la versión de escritorio para guardarlas protegidas y conectar servicios locales.', 'In the web preview, keys last only for this session. Use the desktop app to store them securely and connect local services.')}
        </p>
      </div>

      {/* Add / Edit Provider Modal */}
      <Dialog open={editing} onOpenChange={(open) => { if (open) setEditing(true); else cancelEdit() }}>
        <DialogContent hideClose overlayClassName="ai-provider-overlay" className="z-[131] flex max-h-[min(85vh,780px)] w-[min(92vw,680px)] max-w-2xl flex-col border-border bg-card p-0 text-foreground shadow-2xl">
          <header className="flex items-start justify-between gap-4 border-b border-border/80 bg-secondary/35 px-5 py-3.5">
            <div>
              <span className="text-[9.5px] font-bold uppercase tracking-widest text-primary">{t('CONEXIÓN DE MODELO', 'MODEL CONNECTION')}</span>
              <DialogTitle id="ai-provider-title" className="mt-0.5 text-base font-semibold text-foreground">
                {editingId ? t('Editar conexión', 'Edit connection') : t('Conectar proveedor', 'Connect provider')}
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-[11px] text-muted-foreground">
                {t('Elige el proveedor de texto, imagen, video o audio y comprueba el catálogo.', 'Choose your text, image, video, or audio provider and test the catalog.')}
              </DialogDescription>
            </div>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Cerrar', 'Close')} onClick={cancelEdit}>
              <X size={16} />
            </Button>
          </header>

          <div className="flex flex-col gap-3.5 overflow-auto px-5 py-4">
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-foreground/90">{t('Tipo de conexión', 'Connection type')}</span>
              <Select
                disabled={Boolean(editingId && registry.profiles.some((profile) => profile.id === editingId))}
                value={kind}
                onValueChange={(value) => chooseKind(value as ProviderKind)}
              >
                <SelectTrigger className="h-9 w-full rounded-lg text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {providerKinds.map((provider) => (
                    <SelectItem key={provider.id} value={provider.id}>
                      <span className="inline-flex items-center gap-2">
                        <ProviderLogo kind={provider.id} size={14} />
                        <span>{provider.id === 'compatible' ? t('IA local / compatible con OpenAI', 'Local AI / OpenAI compatible') : provider.name}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(kind === 'compatible' || kind === 'video_local') && (
              <section className="space-y-2 rounded-xl border border-border/80 bg-secondary/25 p-3" aria-label={t('Conexiones locales rápidas', 'Local connection shortcuts')}>
                <div className="flex items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <Cpu size={14} />
                  </span>
                  <div>
                    <strong className="block text-xs font-semibold text-foreground">{t('Conecta una IA local', 'Connect a local AI')}</strong>
                    <p className="m-0 text-[10.5px] text-muted-foreground">
                      {t('Elige tu servidor local de texto o video, o introduce un endpoint compatible.', 'Choose your local text or video server, or enter a compatible endpoint.')}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {localProviderPresets.map((preset) => {
                    const active = name === preset.name && baseUrl === preset.baseUrl
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          setKind(preset.kind)
                          setName(preset.name)
                          setBaseUrl(preset.baseUrl)
                          setApiKey('')
                          setLoadedModels([])
                          setError('')
                          setNotice('')
                        }}
                        className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-primary/60 bg-primary/12 text-foreground'
                            : 'border-border/80 bg-card text-foreground hover:bg-secondary/50'
                        }`}
                      >
                        <strong className="text-[11px] font-semibold">{preset.name}</strong>
                        <small className="truncate text-[10px] font-mono text-muted-foreground">{preset.baseUrl.replace('http://', '')}</small>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-secondary/30 px-3 py-2 text-[11px]">
              <span className="text-muted-foreground">{t('Dirección del servicio', 'Service address')}</span>
              <code className="truncate font-mono text-[10.5px] text-foreground">{baseUrl}</code>
              <Badge variant="outline" className="shrink-0 text-[9px] text-primary">
                {baseUrl.startsWith('http://localhost') ? 'LOCAL' : 'HTTPS'}
              </Badge>
            </div>

            {selectedKind.keyRequired && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-foreground/90">
                    {t('Clave API', 'API key')} <span className="font-normal text-muted-foreground">{t('(requerida)', '(required)')}</span>
                  </span>
                  <span className="text-[10px] text-emerald-500">
                    {isTauri() ? t('Protegida en llavero del sistema', 'Stored in system vault') : t('Sesión en memoria', 'In-memory session')}
                  </span>
                </div>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={editingId && hasSessionKey(editingId) ? t('Clave disponible en esta sesión', 'Key available in this session') : 'sk-…'}
                  className="h-9 rounded-lg text-xs"
                />
              </div>
            )}

            <details className="rounded-lg border border-border/80 bg-secondary/20">
              <summary className="cursor-pointer px-3 py-2 text-[11px] font-semibold text-muted-foreground hover:text-foreground">
                {t('Opciones avanzadas', 'Advanced options')}
              </summary>
              <div className="space-y-3 border-t border-border/70 p-3">
                <div className="space-y-1">
                  <span className="text-[10.5px] font-medium text-muted-foreground">{t('Nombre visible', 'Display name')}</span>
                  <Input value={name} onChange={(event) => setName(event.target.value)} placeholder={selectedKind.name} className="h-8 rounded-lg font-sans text-xs" />
                </div>
                <div className="space-y-1">
                  <span className="text-[10.5px] font-medium text-muted-foreground">{t('URL base', 'Base URL')}</span>
                  <Input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} spellCheck={false} className="h-8 rounded-lg font-mono text-[11px]" />
                </div>
                {!selectedKind.keyRequired && (
                  <div className="space-y-1">
                    <span className="text-[10.5px] font-medium text-muted-foreground">{t('Clave API (opcional)', 'API key (optional)')}</span>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={apiKey}
                      onChange={(event) => setApiKey(event.target.value)}
                      placeholder={t('Solo si tu servidor la solicita', 'Only if your server requires it')}
                      className="h-8 rounded-lg text-xs"
                    />
                  </div>
                )}
              </div>
            </details>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-secondary/30 px-3 py-2.5">
              <span className="text-[11px] text-muted-foreground">
                {loadedModels.length > 0 ? (
                  <><strong className="text-foreground">{loadedModels.length}</strong> {t('modelos encontrados', 'models found')}</>
                ) : (
                  t('Conecta y consulta el catálogo disponible.', 'Connect and check the available model catalog.')
                )}
              </span>
              <Button type="button" variant="secondary" size="sm" disabled={loading} onClick={() => void loadModels()} className="gap-1.5 rounded-lg">
                {loading ? <Spinner className="size-3" /> : <RefreshCw size={12} />}
                <span className={loading ? 'shimmer' : undefined}>
                  {loading ? t('Conectando…', 'Connecting…') : t('Probar conexión', 'Test connection')}
                </span>
              </Button>
            </div>

            {error && (
              <p role="alert" className="m-0 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-300">
                {error}
              </p>
            )}

            {loadedModels.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-xs font-semibold text-foreground">{t('Modelos disponibles', 'Available models')}</h3>
                  <Badge variant="outline" className="font-mono text-[10px]">{loadedModels.length}</Badge>
                </div>
                <div className="max-h-52 overflow-auto rounded-lg border border-border/80 bg-background">
                  {loadedModels.slice(0, 100).map((model) => (
                    <div key={model.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 px-3 py-2 last:border-0">
                      <div className="min-w-0 flex-1">
                        <strong className="block truncate text-[11px] font-semibold text-foreground" title={model.name}>{model.name}</strong>
                        <span className="block truncate font-mono text-[9.5px] text-muted-foreground" title={model.id}>{model.id}</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {AI_TASKS.map((capability) => {
                          const active = model.capabilities.includes(capability)
                          return (
                            <button
                              key={capability}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleCapability(model.id, capability)}
                              className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                                active
                                  ? 'border-primary/45 bg-primary/15 text-primary'
                                  : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {t(...capabilityNames[capability])}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <footer className="flex justify-end gap-2 border-t border-border/80 bg-secondary/35 px-5 py-3">
            <Button type="button" variant="ghost" size="default" onClick={cancelEdit} className="rounded-lg">
              {t('Cancelar', 'Cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="default"
              disabled={!loadedModels.length || loading}
              onClick={() => void saveProvider()}
              className="gap-1.5 rounded-lg"
            >
              <Save size={13} />
              {t('Guardar proveedor', 'Save provider')}
            </Button>
          </footer>
        </DialogContent>
      </Dialog>
    </div>
  )
}
