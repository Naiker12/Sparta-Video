import { useEffect, useMemo, useState } from 'react'
import { AudioLines, Check, Download, FolderPlus, Mic2, Music2, Plus, RefreshCw } from 'lucide-react'
import { t } from '../../../shared/i18n/locale'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/ui/card'
import { ProviderLogo } from '../../../shared/ui/provider-logos'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { Spinner } from '../../../shared/ui/spinner'
import { AI_PREFS_EVENT } from '../services/ai-preferences'
import { readProviderRegistry, type AITask, type ProviderRegistry } from '../services/ai-provider-registry'
import {
  GEMINI_TTS_VOICES,
  generateElevenLabsAudio,
  generateGeminiTTS,
  listElevenLabsVoices,
  type ElevenLabsVoice,
} from '../services/audio-generation'
import { toast } from '../../../shared/ui/toast-service'
import { useEditorStore } from '../editor-store'
import { storeMediaFile } from '../services/media-storage'
import type { MediaItem } from '../model'

type AudioMode = 'voice' | 'audio'
type GeneratedResult = { blob: Blob; url: string; filename: string; label: string; duration: number }

const selectedProvider = (registry: ProviderRegistry, task: AITask) => {
  const value = registry.assignments[task] ?? ''
  const splitAt = value.indexOf('::')
  if (splitAt < 0) return null
  const profileId = value.slice(0, splitAt)
  const modelId = value.slice(splitAt + 2)
  const profile = registry.profiles.find((item) => item.id === profileId)
  const model = profile?.models.find((item) => item.id === modelId)
  return profile && model ? { profile, model } : null
}

export function AudioGenerationPanel() {
  const [registry, setRegistry] = useState<ProviderRegistry>(readProviderRegistry)
  const [mode, setMode] = useState<AudioMode>('voice')
  const [prompt, setPrompt] = useState('')
  const [durationSeconds, setDurationSeconds] = useState(8)
  const [voices, setVoices] = useState<ElevenLabsVoice[]>([])
  const [voiceId, setVoiceId] = useState('')
  const [loadingVoices, setLoadingVoices] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<GeneratedResult | null>(null)

  useEffect(() => {
    const refresh = () => setRegistry(readProviderRegistry())
    window.addEventListener(AI_PREFS_EVENT, refresh)
    return () => window.removeEventListener(AI_PREFS_EVENT, refresh)
  }, [])

  const assignment = useMemo(() => selectedProvider(registry, mode), [registry, mode])
  const profile = assignment?.profile
  const isElevenLabs = profile?.kind === 'elevenlabs'
  const isGeminiTts = profile?.kind === 'gemini' && mode === 'voice'
  const isSupported = isElevenLabs || isGeminiTts
  const effectiveVoices = isGeminiTts ? GEMINI_TTS_VOICES : voices
  const effectiveVoiceId = isGeminiTts ? (voiceId && GEMINI_TTS_VOICES.some((v) => v.id === voiceId) ? voiceId : GEMINI_TTS_VOICES[0].id) : voiceId

  useEffect(() => () => { if (result?.url) URL.revokeObjectURL(result.url) }, [result?.url])

  const loadVoices = async () => {
    if (!profile || profile.kind !== 'elevenlabs') return
    setLoadingVoices(true); setError(''); setNotice('')
    try {
      const available = await listElevenLabsVoices(profile)
      setVoices(available)
      setVoiceId((current) => available.some((voice) => voice.id === current) ? current : available[0]?.id ?? '')
      if (!available.length) setError(t('La cuenta no devolvió voces disponibles.', 'The account returned no available voices.'))
      else setNotice(t(`${available.length} voces disponibles.`, `${available.length} voices available.`))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally { setLoadingVoices(false) }
  }

  const generate = async () => {
    const clean = prompt.trim()
    if (!assignment || !isSupported || !clean || generating) return
    if (mode === 'voice' && !effectiveVoiceId) {
      setError(t('Carga y selecciona una voz antes de generar.', 'Load and select a voice before generating.'))
      return
    }
    setGenerating(true); setError(''); setNotice('')
    try {
      const safeLabel = clean.slice(0, 36).replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'sparta-audio'
      let blob: Blob
      let filename: string
      if (isGeminiTts) {
        const res = await generateGeminiTTS({
          profile: assignment.profile,
          modelId: assignment.model.id,
          text: clean,
          voiceName: effectiveVoiceId,
        })
        blob = res.blob
        filename = `narracion-gemini-${safeLabel}.${res.extension}`
      } else {
        const encoded = await generateElevenLabsAudio({
          profile: assignment.profile,
          modelId: assignment.model.id,
          task: mode,
          text: clean,
          voiceId: mode === 'voice' ? effectiveVoiceId : undefined,
          durationSeconds: mode === 'audio' ? durationSeconds : undefined,
        })
        const binary = atob(encoded)
        const bytes = new Uint8Array(binary.length)
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
        blob = new Blob([bytes], { type: 'audio/mpeg' })
        filename = `${mode === 'voice' ? 'narracion' : 'efecto'}-${safeLabel}.mp3`
      }
      const url = URL.createObjectURL(blob)
      setResult({
        blob,
        url,
        filename,
        label: assignment.model.name,
        duration: mode === 'audio' ? durationSeconds : Math.max(2, Math.round(clean.length / 15)),
      })
      setNotice(t('Audio listo para escuchar, insertar o descargar.', 'Audio is ready to preview, insert or download.'))
      toast.success(t('Audio generado', 'Audio generated'), { description: filename })
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(message.includes('Failed to fetch') || message.includes('NetworkError')
        ? t('No se pudo conectar desde el navegador. Usa la app Tauri para generar audio sin restricciones CORS.', 'The browser could not connect. Use the Tauri desktop app to generate audio without CORS restrictions.')
        : message)
    } finally { setGenerating(false) }
  }

  const addToLibrary = async () => {
    if (!result) return
    const id = `local-ai-audio-${crypto.randomUUID()}`
    const sizeBytes = result.blob.size
    const sizeStr = sizeBytes >= 1_000_000 ? `${(sizeBytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(sizeBytes / 1000))} KB`
    const asset: MediaItem = {
      id,
      title: result.filename,
      detail: `AUDIO · ${sizeStr}`,
      thumb: 'wave',
      type: 'audio',
      status: 'ready',
    }
    const file = new File([result.blob], result.filename, { type: 'audio/mpeg' })
    try {
      await storeMediaFile(id, file)
    } catch {
      /* asset is still added to store */
    }
    useEditorStore.getState().addAssets([asset])
    useEditorStore.getState().selectMedia(id)
    toast.success(t('Audio agregado a la biblioteca', 'Audio added to media library'), { description: result.filename })
    return asset
  }

  const addToTimeline = async () => {
    if (!result) return
    const asset = await addToLibrary()
    if (!asset) return
    const playhead = useEditorStore.getState().playhead
    const clipId = useEditorStore.getState().addMedia(asset, playhead)
    if (clipId) {
      toast.success(t('Audio insertado en la línea de tiempo', 'Audio inserted into timeline'), { description: result.filename })
    } else {
      toast.warning(t('Elige una pista de audio desbloqueada para insertar este medio.', 'Choose an unlocked audio track to insert this media.'))
    }
  }

  const switchMode = (next: AudioMode) => {
    setMode(next); setError(''); setNotice(''); setResult(null); setVoices([]); setVoiceId('')
  }

  return (
    <section className="space-y-2.5 p-1 pb-4">
      <Card className="gap-2 border-border/80 bg-card/90">
        <CardHeader className="pb-0 pt-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/12 text-primary">
              {assignment ? <ProviderLogo kind={assignment.profile.kind} size={15} /> : <AudioLines size={14} />}
            </span>
            <div className="min-w-0">
              <CardTitle className="text-[12px]">{t('Estudio de Voz y Audio IA', 'AI Voice & Audio Studio')}</CardTitle>
              <CardDescription className="truncate text-[10.5px]">
                {assignment ? `${assignment.profile.name} · ${assignment.model.name}` : t('Sin modelo asignado', 'No model assigned')}
              </CardDescription>
            </div>
          </div>
          <CardAction>
            <Badge
              variant={isElevenLabs ? 'outline' : 'secondary'}
              className={isElevenLabs ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500' : ''}
            >
              {isElevenLabs ? t('Conectado', 'Connected') : t('Configurar', 'Setup')}
            </Badge>
          </CardAction>
        </CardHeader>
        {!isElevenLabs && (
          <CardContent className="pb-3 pt-0">
            <p className="m-0 text-[10.5px] leading-relaxed text-muted-foreground">
              {t('Asigna un modelo de ElevenLabs en Preferencias → IA y Proveedores para generar narración o efectos sonoros.', 'Assign an ElevenLabs model in Preferences → AI Providers to generate voiceover or sound effects.')}
            </p>
          </CardContent>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-muted p-1" role="tablist" aria-label={t('Tipo de audio', 'Audio type')}>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'voice'}
          onClick={() => switchMode('voice')}
          className={`flex h-7 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'voice' ? 'bg-card font-semibold text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Mic2 size={12} />
          {t('Voz y narración', 'Voiceover')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'audio'}
          onClick={() => switchMode('audio')}
          className={`flex h-7 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
            mode === 'audio' ? 'bg-card font-semibold text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Music2 size={12} />
          {t('Efecto sonoro', 'Sound FX')}
        </button>
      </div>

      <Card className="gap-2.5 border-border/80 bg-card/90">
        <CardContent className="space-y-2.5 p-3">
          {mode === 'voice' ? (
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-muted-foreground">{t('Voz', 'Voice')}</span>
              <div className="flex items-center gap-1.5">
                <Select value={effectiveVoiceId || undefined} onValueChange={setVoiceId} disabled={!effectiveVoices.length}>
                  <SelectTrigger aria-label={t('Voz', 'Voice')} className="h-7 flex-1 min-w-0 rounded-lg px-2 text-[11px]">
                    <SelectValue placeholder={t('Carga las voces de tu cuenta', 'Load voices from your account')} />
                  </SelectTrigger>
                  <SelectContent>
                    {effectiveVoices.map((voice) => (
                      <SelectItem key={voice.id} value={voice.id} className="text-[11px]">
                        {voice.name}{voice.category ? ` · ${voice.category}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {isElevenLabs && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={loadingVoices}
                    onClick={() => void loadVoices()}
                    aria-label={t('Cargar voces', 'Load voices')}
                    title={t('Cargar voces', 'Load voices')}
                  >
                    {loadingVoices ? <Spinner className="size-3" /> : <RefreshCw size={12} />}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-muted-foreground">{t('Duración estimada', 'Approximate duration')}</span>
              <Select value={String(durationSeconds)} onValueChange={(v) => setDurationSeconds(Number(v))}>
                <SelectTrigger aria-label={t('Duración estimada', 'Approximate duration')} className="h-7 w-full rounded-lg px-2 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[4, 8, 15, 30].map((sec) => (
                    <SelectItem key={sec} value={String(sec)} className="text-[11px]">
                      {sec} {t('segundos', 'seconds')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground" htmlFor="audio-generation-prompt">
              {mode === 'voice' ? t('Texto de narración', 'Narration text') : t('Describe el sonido', 'Describe the sound')}
            </label>
            <textarea
              id="audio-generation-prompt"
              rows={3}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              maxLength={10_000}
              placeholder={mode === 'voice' ? t('Escribe o pega aquí la narración…', 'Write or paste the narration…') : t('Ej.: olas suaves con viento ligero y aves…', 'E.g. gentle waves, light wind, and seabirds…')}
              className="w-full resize-none rounded-lg border border-border bg-input p-2 text-[11px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[9.5px] text-muted-foreground">{prompt.length.toLocaleString()} / 10 000</span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!isSupported || !prompt.trim() || generating || (mode === 'voice' && !effectiveVoiceId)}
              onClick={() => void generate()}
              className="h-7 gap-1.5 rounded-lg px-3 text-[11px]"
            >
              {generating ? <Spinner className="size-3 text-primary-foreground" /> : <Music2 size={12} />}
              <span className={generating ? 'shimmer' : undefined}>
                {generating ? t('Generando…', 'Generating…') : t('Generar audio', 'Generate audio')}
              </span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {(error || notice) && (
        <p
          role={error ? 'alert' : 'status'}
          className={`m-0 rounded-lg border px-2.5 py-2 text-[10.5px] ${
            error
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {error || notice}
        </p>
      )}

      {result && (
        <Card className="gap-2 border-emerald-500/30 bg-card p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Check size={13} className="text-emerald-500" />
            <span className="truncate">{result.filename}</span>
          </div>
          <audio controls preload="metadata" src={result.url} className="h-8 w-full">
            {t('Tu navegador no puede reproducir este audio.', 'Your browser cannot play this audio.')}
          </audio>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="primary" size="xs" onClick={() => void addToTimeline()} className="flex-1 gap-1 rounded-lg">
              <Plus size={11} />
              {t('Línea de tiempo', 'Timeline')}
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={() => void addToLibrary()} className="gap-1 rounded-lg">
              <FolderPlus size={11} />
              {t('Biblioteca', 'Library')}
            </Button>
            <a
              href={result.url}
              download={result.filename}
              className="inline-flex h-6 items-center gap-1 rounded-lg border border-border px-2 text-[10.5px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Download size={11} />
              MP3
            </a>
          </div>
        </Card>
      )}
    </section>
  )
}
