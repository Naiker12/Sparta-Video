import { memo, useMemo, useState } from 'react'
import { Captions, Check, CheckCircle2, ChevronDown, ChevronRight, Clock, FileText, ImageIcon, Mic2, Music2, Pencil, RotateCcw } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../../../shared/ui/card'
import { t } from '../../../../shared/i18n/locale'
import type { SceneSummary } from '../../events'
import type { ProductionOptions, ScriptPartData } from '../../types'

const GEMINI_VOICES = ['Kore', 'Puck', 'Charon', 'Aoede', 'Fenrir'] as const

export interface ScriptCardProps {
  part: ScriptPartData
  onUpdateScene?: (scriptId: string, sceneId: string, patch: Partial<SceneSummary>) => void
  onApproveScript?: (scriptId: string, scenes: SceneSummary[], options?: ProductionOptions) => void
  onRegenerateScene?: (scriptId: string, sceneId: string) => void
}

function countWords(scenes: SceneSummary[]): number {
  return scenes.reduce((sum, s) => {
    const words = s.narration.trim().split(/\s+/).filter(Boolean).length
    return sum + words
  }, 0)
}

export const ScriptCard = memo(function ScriptCard({
  part,
  onUpdateScene,
  onApproveScript,
  onRegenerateScene,
}: ScriptCardProps) {
  const [localScenes, setLocalScenes] = useState<SceneSummary[]>(part.scenes)
  const [expandedId, setExpandedId] = useState<string | null>(part.scenes[0]?.scene_id ?? null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [approvedLocal, setApprovedLocal] = useState(Boolean(part.approved))
  const [options, setOptions] = useState<ProductionOptions>({
    generateImages: true,
    generateVoice: true,
    voiceName: 'Kore',
    generateSubtitles: true,
    generateMusic: false,
  })

  const scenes = onUpdateScene ? part.scenes : localScenes
  const isApproved = part.approved ?? approvedLocal

  const stats = useMemo(() => {
    const totalMs = scenes.reduce((acc, s) => acc + Math.max(0, s.duration_ms), 0)
    const words = countWords(scenes)
    return {
      totalSec: (totalMs / 1000).toFixed(1),
      words,
    }
  }, [scenes])

  const updateScene = (sceneId: string, patch: Partial<SceneSummary>) => {
    if (onUpdateScene) {
      onUpdateScene(part.scriptId, sceneId, patch)
    } else {
      setLocalScenes((prev) =>
        prev.map((scene) => (scene.scene_id === sceneId ? { ...scene, ...patch } : scene)),
      )
    }
  }

  const handleApprove = () => {
    setApprovedLocal(true)
    setEditingId(null)
    onApproveScript?.(part.scriptId, scenes, options)
  }

  return (
    <Card className="mt-2 border-primary/25 bg-card shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-1.5 pt-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <FileText size={13} className="shrink-0 text-primary" />
          <CardTitle className="truncate text-[11.5px]">
            {t('Guion por escenas', 'Scene script')}
          </CardTitle>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Badge variant="secondary" className="px-1.5 py-0 text-[9px]">
            {scenes.length} {t('escenas', 'scenes')}
          </Badge>
          <Badge variant="outline" className="gap-1 px-1.5 py-0 font-mono text-[9px]">
            <Clock size={9} />
            {stats.totalSec}s
          </Badge>
          <Badge variant="outline" className="px-1.5 py-0 font-mono text-[9px]">
            {stats.words} {t('pal.', 'words')}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-1.5 pb-2.5 pt-0">
        {scenes.map((scene) => {
          const isOpen = expandedId === scene.scene_id
          const isEditing = editingId === scene.scene_id
          return (
            <div
              key={scene.scene_id}
              className="overflow-hidden rounded-lg border border-border/70 bg-secondary/25"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : scene.scene_id)}
                className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-secondary/45 cursor-pointer"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {isOpen ? (
                    <ChevronDown size={11} className="shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronRight size={11} className="shrink-0 text-muted-foreground" />
                  )}
                  <span className="rounded bg-primary/15 px-1 font-mono text-[9px] font-semibold text-primary">
                    {scene.index + 1}
                  </span>
                  <span className="truncate text-[10.5px] font-semibold text-foreground">
                    {scene.title}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">
                  {(scene.duration_ms / 1000).toFixed(1)}s
                </span>
              </button>

              {isOpen && (
                <div className="space-y-2 border-t border-border/60 px-2.5 py-2 text-[10.5px]">
                  {isEditing ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={scene.title}
                          aria-label={t('Título de la escena', 'Scene title')}
                          onChange={(e) => updateScene(scene.scene_id, { title: e.target.value })}
                          className="min-w-0 flex-1 rounded border border-border bg-input px-2 py-1 text-[10.5px] text-foreground outline-none focus:border-primary"
                        />
                        <input
                          type="number"
                          min={0.5}
                          step={0.5}
                          value={Number((scene.duration_ms / 1000).toFixed(1))}
                          aria-label={t('Duración (segundos)', 'Duration (seconds)')}
                          onChange={(e) => {
                            const sec = Number.parseFloat(e.target.value)
                            if (Number.isFinite(sec) && sec > 0) {
                              updateScene(scene.scene_id, { duration_ms: Math.round(sec * 1000) })
                            }
                          }}
                          className="w-16 rounded border border-border bg-input px-1.5 py-1 font-mono text-[10px] text-foreground outline-none focus:border-primary"
                        />
                      </div>
                      <label className="block space-y-0.5">
                        <span className="text-[9.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t('Narración / Voz', 'Narration / Voice')}
                        </span>
                        <textarea
                          rows={2}
                          value={scene.narration}
                          onChange={(e) => updateScene(scene.scene_id, { narration: e.target.value })}
                          className="w-full resize-none rounded border border-border bg-input px-2 py-1 text-[10.5px] leading-snug text-foreground outline-none focus:border-primary"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <span className="text-[9.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t('Prompt visual', 'Visual prompt')}
                        </span>
                        <textarea
                          rows={2}
                          value={scene.visual_prompt}
                          onChange={(e) => updateScene(scene.scene_id, { visual_prompt: e.target.value })}
                          className="w-full resize-none rounded border border-border bg-input px-2 py-1 text-[10.5px] leading-snug text-foreground outline-none focus:border-primary"
                        />
                      </label>
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          onClick={() => setEditingId(null)}
                          className="h-6 gap-1 text-[10px]"
                        >
                          <Check size={10} />
                          {t('Listo', 'Done')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {scene.narration && (
                        <div>
                          <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {t('Narración', 'Narration')}
                          </span>
                          <p className="m-0 mt-0.5 leading-snug text-foreground">{scene.narration}</p>
                        </div>
                      )}
                      {scene.visual_prompt && (
                        <div>
                          <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {t('Visual', 'Visual')}
                          </span>
                          <p className="m-0 mt-0.5 leading-snug text-muted-foreground">{scene.visual_prompt}</p>
                        </div>
                      )}
                      <div className="flex items-center justify-end gap-1 pt-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setEditingId(scene.scene_id)}
                          className="h-6 gap-1 px-1.5 text-[9.5px]"
                        >
                          <Pencil size={10} />
                          {t('Editar', 'Edit')}
                        </Button>
                        {onRegenerateScene && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => onRegenerateScene(part.scriptId, scene.scene_id)}
                            className="h-6 gap-1 px-1.5 text-[9.5px]"
                          >
                            <RotateCcw size={10} />
                            {t('Regenerar', 'Regenerate')}
                          </Button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}

        {!isApproved && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-secondary/20 px-2 py-1.5">
            <button
              type="button"
              aria-pressed={options.generateImages}
              onClick={() => setOptions((prev) => ({ ...prev, generateImages: !prev.generateImages }))}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                options.generateImages
                  ? 'border-primary/40 bg-primary/12 text-primary'
                  : 'border-border/70 bg-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <ImageIcon size={10} />
              {t('Imágenes', 'Images')}
            </button>
            <button
              type="button"
              aria-pressed={options.generateVoice}
              onClick={() => setOptions((prev) => ({ ...prev, generateVoice: !prev.generateVoice }))}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                options.generateVoice
                  ? 'border-primary/40 bg-primary/12 text-primary'
                  : 'border-border/70 bg-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Mic2 size={10} />
              {t('Voz', 'Voice')}
            </button>
            {options.generateVoice && (
              <select
                aria-label={t('Voz de narración', 'Narration voice')}
                value={options.voiceName}
                onChange={(e) => setOptions((prev) => ({ ...prev, voiceName: e.target.value }))}
                className="h-5 rounded-md border border-border/70 bg-background px-1.5 text-[9.5px] text-foreground outline-none focus:border-primary"
              >
                {GEMINI_VOICES.map((voice) => (
                  <option key={voice} value={voice}>
                    {voice}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              aria-pressed={options.generateSubtitles}
              onClick={() => setOptions((prev) => ({ ...prev, generateSubtitles: !prev.generateSubtitles }))}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                options.generateSubtitles
                  ? 'border-primary/40 bg-primary/12 text-primary'
                  : 'border-border/70 bg-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Captions size={10} />
              {t('Subtítulos', 'Captions')}
            </button>
            <button
              type="button"
              aria-pressed={options.generateMusic}
              onClick={() => setOptions((prev) => ({ ...prev, generateMusic: !prev.generateMusic }))}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                options.generateMusic
                  ? 'border-primary/40 bg-primary/12 text-primary'
                  : 'border-border/70 bg-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Music2 size={10} />
              {t('Música', 'Music')}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          {isApproved ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-500">
              <CheckCircle2 size={12} />
              {t('Guion aprobado', 'Script approved')}
            </span>
          ) : (
            <span className="text-[10px] text-muted-foreground">
              {t('Elige qué generar y edita cualquier escena', 'Choose what to generate and edit any scene')}
            </span>
          )}
          <Button
            type="button"
            variant={isApproved ? 'secondary' : 'primary'}
            size="xs"
            disabled={!isApproved && !options.generateImages && !options.generateVoice && !options.generateSubtitles && !options.generateMusic}
            onClick={handleApprove}
            className="h-6 gap-1 px-2.5 text-[10px]"
          >
            <Check size={11} />
            {isApproved ? t('Aprobado', 'Approved') : t('Aprobar guion', 'Approve script')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
})
