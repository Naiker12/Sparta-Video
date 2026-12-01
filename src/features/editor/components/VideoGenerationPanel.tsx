import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Clapperboard,
  Film,
  Layers,
  Palette,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react'
import { t } from '../../../shared/i18n/locale'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/ui/card'
import { Input } from '../../../shared/ui/input'
import { Marker, MarkerContent, MarkerIcon } from '../../../shared/ui/marker'
import { Queue, QueueHeader, QueueItemIndicator, QueueList } from '../../../shared/ui/ai-elements'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { Spinner } from '../../../shared/ui/spinner'
import { ProviderLogo } from '../../../shared/ui/provider-logos'
import { toast } from '../../../shared/ui/toast-service'
import { useEditorStore } from '../editor-store'
import { AI_PREFS_EVENT } from '../services/ai-preferences'
import { readProviderRegistry, type ProviderRegistry } from '../services/ai-provider-registry'
import {
  CAMERA_MOTION_LABELS,
  composeScenePrompt,
  generateVideoClip,
  insertGeneratedScenesIntoTimeline,
  VIDEO_STYLE_PRESETS,
  type VideoAspectRatio,
  type VideoCameraMotion,
  type VideoScenePlan,
  type VideoStylePresetId,
} from '../services/video-generation'

function getAssignedVideoProvider(registry: ProviderRegistry) {
  const assigned = registry.assignments.video ?? ''
  const splitAt = assigned.indexOf('::')
  if (splitAt > 0) {
    const profileId = assigned.slice(0, splitAt)
    const modelId = assigned.slice(splitAt + 2)
    const profile = registry.profiles.find((item) => item.id === profileId)
    const model = profile?.models.find((item) => item.id === modelId && item.capabilities.includes('video'))
    if (profile && model) return { profile, model }
  }
  for (const profile of registry.profiles) {
    const model = profile.models.find((item) => item.capabilities.includes('video'))
    if (model) return { profile, model }
  }
  return null
}

function createDefaultScene(index: number): VideoScenePlan {
  return {
    id: crypto.randomUUID(),
    title: `${t('Escena', 'Scene')} ${index + 1}`,
    prompt: '',
    cameraMotion: index === 0 ? 'dolly-in' : 'slow-pan',
    durationSeconds: 5,
    status: 'idle',
  }
}

interface VideoGenerationPanelProps {
  initialScenes?: VideoScenePlan[] | null
}

export function VideoGenerationPanel({ initialScenes }: VideoGenerationPanelProps) {
  const sequence = useEditorStore((state) => state.sequence)
  const [registry, setRegistry] = useState<ProviderRegistry>(readProviderRegistry)
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>(() =>
    sequence.height > sequence.width ? '9:16' : sequence.width === sequence.height ? '1:1' : '16:9',
  )
  const [stylePreset, setStylePreset] = useState<VideoStylePresetId>('cinematic')
  const [continuityPrompt, setContinuityPrompt] = useState('')
  const [scenes, setScenes] = useState<VideoScenePlan[]>(() =>
    initialScenes && initialScenes.length > 0
      ? initialScenes
      : [
          {
            id: crypto.randomUUID(),
            title: t('Escena 1 · Gancho', 'Scene 1 · Hook'),
            prompt: '',
            cameraMotion: 'dolly-in',
            durationSeconds: 5,
            status: 'idle',
          },
          {
            id: crypto.randomUUID(),
            title: t('Escena 2 · Desarrollo', 'Scene 2 · Body'),
            prompt: '',
            cameraMotion: 'tracking',
            durationSeconds: 6,
            status: 'idle',
          },
        ],
  )
  const [batchRunning, setBatchRunning] = useState(false)
  const [inserting, setInserting] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const refresh = () => setRegistry(readProviderRegistry())
    window.addEventListener(AI_PREFS_EVENT, refresh)
    return () => window.removeEventListener(AI_PREFS_EVENT, refresh)
  }, [])

  const videoProvider = useMemo(() => getAssignedVideoProvider(registry), [registry])
  const totalDuration = useMemo(() => scenes.reduce((sum, s) => sum + s.durationSeconds, 0), [scenes])
  const readyCount = useMemo(() => scenes.filter((s) => s.status === 'done' && s.blob).length, [scenes])
  const anyGenerating = batchRunning || scenes.some((s) => s.status === 'generating')

  const updateScene = (id: string, patch: Partial<VideoScenePlan>) => {
    setScenes((prev) => prev.map((scene) => (scene.id === id ? { ...scene, ...patch } : scene)))
  }

  const removeScene = (id: string) => {
    setScenes((prev) => {
      const target = prev.find((s) => s.id === id)
      if (target?.videoUrl) URL.revokeObjectURL(target.videoUrl)
      const next = prev.filter((s) => s.id !== id)
      return next.length > 0 ? next : [createDefaultScene(0)]
    })
  }

  const addScene = () => {
    setScenes((prev) => [...prev, createDefaultScene(prev.length)])
  }

  const generateSingleScene = async (sceneId: string, signal?: AbortSignal): Promise<boolean> => {
    if (!videoProvider) {
      toast.warning(t('Conecta un proveedor de Video en Preferencias → IA y Proveedores', 'Connect a Video provider in Preferences → AI Providers'))
      return false
    }
    const index = scenes.findIndex((s) => s.id === sceneId)
    const scene = scenes[index]
    if (!scene || !scene.prompt.trim()) {
      updateScene(sceneId, { status: 'error', error: t('Escribe un prompt visual para esta escena.', 'Write a visual prompt for this scene.') })
      return false
    }

    updateScene(sceneId, { status: 'generating', error: undefined, progressLabel: t('Iniciando generación…', 'Starting generation…') })
    try {
      const fullPrompt = composeScenePrompt({
        scenePrompt: scene.prompt,
        cameraMotion: scene.cameraMotion,
        stylePreset,
        continuityPrompt,
        sceneIndex: index,
        totalScenes: scenes.length,
      })
      const { blob, mimeType } = await generateVideoClip({
        profile: videoProvider.profile,
        modelId: videoProvider.model.id,
        prompt: fullPrompt,
        aspectRatio,
        durationSeconds: scene.durationSeconds,
        onProgress: (label) => updateScene(sceneId, { progressLabel: label }),
        signal,
      })
      if (scene.videoUrl) URL.revokeObjectURL(scene.videoUrl)
      const videoUrl = URL.createObjectURL(blob)
      updateScene(sceneId, {
        status: 'done',
        blob,
        mimeType,
        videoUrl,
        progressLabel: undefined,
        error: undefined,
      })
      return true
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        updateScene(sceneId, { status: 'idle', progressLabel: undefined })
        return false
      }
      const message = reason instanceof Error ? reason.message : String(reason)
      updateScene(sceneId, {
        status: 'error',
        progressLabel: undefined,
        error: message.includes('Failed to fetch')
          ? t('No se pudo conectar al servidor de video (revisa URL, CORS o servidor local).', 'Could not reach the video server (check URL, CORS, or local server).')
          : message,
      })
      return false
    }
  }

  const generateAllScenes = async () => {
    if (!videoProvider) {
      toast.warning(t('Conecta una API de Video (Google Veo, Fal.ai, Runway o Local) en Preferencias.', 'Connect a Video API (Google Veo, Fal.ai, Runway, or Local) in Preferences.'))
      return
    }
    const pending = scenes.filter((s) => s.prompt.trim() && s.status !== 'done')
    if (pending.length === 0) {
      toast.info(t('Escribe el prompt de al menos una escena pendiente.', 'Write a prompt for at least one pending scene.'))
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setBatchRunning(true)
    setScenes((prev) => prev.map((s) => (pending.some((p) => p.id === s.id) ? { ...s, status: 'queued', error: undefined } : s)))
    let completed = 0
    try {
      for (const item of pending) {
        if (controller.signal.aborted) break
        const ok = await generateSingleScene(item.id, controller.signal)
        if (ok) completed += 1
      }
      if (completed > 0) {
        toast.success(t(`${completed} escena(s) generadas`, `${completed} scene(s) generated`), {
          description: t('Ya puedes montarlas en la línea de tiempo.', 'Ready to stitch onto the timeline.'),
        })
      }
    } finally {
      setBatchRunning(false)
      abortRef.current = null
    }
  }

  const stopBatch = () => {
    abortRef.current?.abort()
  }

  const handleInsertAllToTimeline = async () => {
    if (readyCount === 0 || inserting) return
    setInserting(true)
    try {
      const { inserted, totalDuration: addedDur } = await insertGeneratedScenesIntoTimeline(scenes, { addMarkers: true })
      if (inserted > 0) {
        toast.success(
          t(`${inserted} escena(s) montadas (${addedDur}s)`, `${inserted} scene(s) stitched (${addedDur}s)`),
          { description: t('Clips y marcadores añadidos a la línea de tiempo.', 'Clips and markers added to the timeline.') },
        )
      } else {
        toast.warning(t('Desbloquea una pista de video para insertar las escenas.', 'Unlock a video track to insert generated scenes.'))
      }
    } finally {
      setInserting(false)
    }
  }

  return (
    <div className="space-y-3 p-1 pb-4">
      {/* Connected Video Provider Card */}
      <Card className="gap-2 border-border/80 bg-card/90">
        <CardHeader className="pb-0 pt-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/12 text-primary">
              {videoProvider ? <ProviderLogo kind={videoProvider.profile.kind} size={16} /> : <Clapperboard size={14} />}
            </span>
            <div className="min-w-0">
              <CardTitle className="text-[12px]">{t('Estudio de Video IA (Multi-escena)', 'AI Video Studio (Multi-scene)')}</CardTitle>
              <CardDescription className="truncate text-[10.5px]">
                {videoProvider
                  ? `${videoProvider.profile.name} · ${videoProvider.model.name}`
                  : t('Sin proveedor de video asignado', 'No video provider assigned')}
              </CardDescription>
            </div>
          </div>
          <CardAction>
            <Badge
              variant={videoProvider ? 'outline' : 'secondary'}
              className={videoProvider ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400' : ''}
            >
              {videoProvider ? t('Conectado', 'Connected') : t('Configurar', 'Setup')}
            </Badge>
          </CardAction>
        </CardHeader>
        {!videoProvider && (
          <CardContent className="pb-3 pt-0">
            <p className="m-0 text-[10.5px] leading-relaxed text-muted-foreground">
              {t(
                'Conecta Google Veo / Flow, Fal.ai (Kling, Wan, Luma), Runway o un servidor local (ComfyUI / Wan / LTX-Video) en Preferencias → IA y Proveedores y asígnalo a la tarea Video.',
                'Connect Google Veo / Flow, Fal.ai (Kling, Wan, Luma), Runway, or a local server (ComfyUI / Wan / LTX-Video) in Preferences → AI Providers and assign it to Video.',
              )}
            </p>
          </CardContent>
        )}
      </Card>

      {/* Global Long-Form Continuity Settings */}
      <Card className="gap-2.5 border-border/80 bg-card/85">
        <CardContent className="space-y-2.5 p-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-muted-foreground">{t('Formato', 'Aspect ratio')}</span>
              <Select value={aspectRatio} onValueChange={(v) => setAspectRatio(v as VideoAspectRatio)} disabled={anyGenerating}>
                <SelectTrigger className="h-7 w-full min-w-0 rounded-lg px-2 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="16:9">16:9 Horizontal</SelectItem>
                  <SelectItem value="9:16">9:16 Vertical</SelectItem>
                  <SelectItem value="1:1">1:1 Cuadrado</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-muted-foreground">{t('Estilo visual', 'Visual style')}</span>
              <Select value={stylePreset} onValueChange={(v) => setStylePreset(v as VideoStylePresetId)} disabled={anyGenerating}>
                <SelectTrigger className="h-7 w-full min-w-0 rounded-lg px-2 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(VIDEO_STYLE_PRESETS) as VideoStylePresetId[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {t(VIDEO_STYLE_PRESETS[key].label, VIDEO_STYLE_PRESETS[key].labelEn)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
              <Palette size={11} className="text-primary" />
              {t('Continuidad visual (personaje, luz y paleta compartida)', 'Visual continuity (shared character, lighting & palette)')}
            </span>
            <Input
              value={continuityPrompt}
              disabled={anyGenerating}
              onChange={(e) => setContinuityPrompt(e.target.value)}
              placeholder={t('Ej: protagonista con chaqueta azul, luz cálida de atardecer…', 'e.g. protagonist in blue jacket, warm sunset light…')}
              className="h-7 rounded-lg font-sans text-[11px]"
            />
          </div>
        </CardContent>
      </Card>

      {/* Scene Queue */}
      <Queue>
        <QueueHeader>
          <div className="flex items-center gap-1.5">
            <Layers size={13} className="text-primary" />
            <span className="text-[11px] font-semibold text-foreground">{t('Escenas del video largo', 'Long-form scenes')}</span>
            <Badge variant="outline" className="font-mono text-[9.5px]">
              {scenes.length} · {totalDuration}s
            </Badge>
          </div>
          <Button type="button" variant="outline" size="xs" onClick={addScene} disabled={anyGenerating} className="gap-1 rounded-lg">
            <Plus size={12} />
            {t('Escena', 'Scene')}
          </Button>
        </QueueHeader>

        <QueueList>
        {scenes.map((scene, idx) => (
          <Card key={scene.id} className="gap-2 border-border/80 bg-card/90">
            <CardHeader className="items-center pb-0 pt-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <QueueItemIndicator status={scene.status} />
                <Badge variant="secondary" className="shrink-0 font-mono text-[9.5px]">
                  #{idx + 1}
                </Badge>
                <Input
                  value={scene.title}
                  disabled={anyGenerating}
                  onChange={(e) => updateScene(scene.id, { title: e.target.value })}
                  className="h-6 border-transparent bg-transparent px-1 font-sans text-[11.5px] font-semibold hover:border-border/60 focus-visible:bg-input"
                />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={anyGenerating || scenes.length <= 1}
                  onClick={() => removeScene(scene.id)}
                  title={t('Eliminar escena', 'Remove scene')}
                >
                  <Trash2 size={12} />
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-2 pb-2.5 pt-0">
              <textarea
                rows={2}
                disabled={anyGenerating}
                value={scene.prompt}
                onChange={(e) => updateScene(scene.id, { prompt: e.target.value })}
                placeholder={t('Describe exactamente qué ocurre visualmente en esta escena…', 'Describe exactly what happens visually in this scene…')}
                className="w-full resize-none rounded-lg border border-border/80 bg-input px-2.5 py-1.5 text-[11px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />

              <div className="flex items-center gap-1.5">
                <Select
                  value={scene.cameraMotion}
                  onValueChange={(v) => updateScene(scene.id, { cameraMotion: v as VideoCameraMotion })}
                  disabled={anyGenerating}
                >
                  <SelectTrigger className="h-6 flex-1 min-w-0 rounded-md px-2 text-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CAMERA_MOTION_LABELS) as VideoCameraMotion[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {t(CAMERA_MOTION_LABELS[key].es, CAMERA_MOTION_LABELS[key].en)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={String(scene.durationSeconds)}
                  onValueChange={(v) => updateScene(scene.id, { durationSeconds: Number(v) })}
                  disabled={anyGenerating}
                >
                  <SelectTrigger className="h-6 w-[66px] min-w-0 rounded-md px-2 font-mono text-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[4, 5, 6, 8, 10].map((sec) => (
                      <SelectItem key={sec} value={String(sec)}>
                        {sec}s
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  disabled={anyGenerating || !videoProvider || !scene.prompt.trim()}
                  onClick={() => void generateSingleScene(scene.id)}
                  className="gap-1 rounded-md"
                >
                  <Play size={10} fill="currentColor" />
                  {scene.status === 'done' ? t('Regenerar', 'Redo') : t('Generar', 'Generate')}
                </Button>
              </div>

              {(scene.status === 'generating' || scene.status === 'queued') && (
                <Marker role="status" className="w-full rounded-lg border border-primary/20 bg-primary/[0.06] px-2 py-1.5 text-[10.5px]">
                  <MarkerIcon className="size-4 rounded-full"><Spinner className="size-2.5" /></MarkerIcon>
                  <MarkerContent className="truncate text-muted-foreground shimmer">
                    {scene.status === 'queued'
                      ? t('En cola para generar…', 'Queued for generation…')
                      : scene.progressLabel || t('Renderizando escena…', 'Rendering scene…')}
                  </MarkerContent>
                </Marker>
              )}

              {scene.status === 'error' && scene.error && (
                <p className="m-0 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1 text-[10px] text-destructive">
                  {scene.error}
                </p>
              )}

              {scene.videoUrl && (
                <video
                  src={scene.videoUrl}
                  controls
                  muted
                  loop
                  playsInline
                  className="aspect-video w-full rounded-lg border border-border/70 bg-black object-cover"
                />
              )}
            </CardContent>
          </Card>
        ))}
        </QueueList>
      </Queue>

      {/* Batch Actions */}
      <div className="space-y-2 pt-1">
        {batchRunning ? (
          <Button type="button" variant="destructive" size="default" onClick={stopBatch} className="w-full gap-2 rounded-xl">
            <Square size={12} fill="currentColor" />
            <span className="shimmer">{t('Detener generación por lotes', 'Stop batch generation')}</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            size="default"
            disabled={!videoProvider || anyGenerating}
            onClick={() => void generateAllScenes()}
            className="w-full gap-2 rounded-xl"
          >
            <Play size={12} fill="currentColor" />
            <span>
              {t(`Generar todas las escenas (${scenes.length} · ${totalDuration}s)`, `Generate all scenes (${scenes.length} · ${totalDuration}s)`)}
            </span>
          </Button>
        )}

        {readyCount > 0 && (
          <Button
            type="button"
            variant="outline"
            size="default"
            disabled={inserting}
            onClick={() => void handleInsertAllToTimeline()}
            className="w-full gap-2 rounded-xl border-emerald-500/35 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
          >
            <Film size={13} />
            <span>
              {inserting
                ? t('Montando en línea de tiempo…', 'Stitching onto timeline…')
                : t(`Montar ${readyCount} escena(s) en línea de tiempo`, `Stitch ${readyCount} scene(s) onto timeline`)}
            </span>
          </Button>
        )}
      </div>
    </div>
  )
}
