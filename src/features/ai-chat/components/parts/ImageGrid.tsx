import { memo, useState } from 'react'
import { convertFileSrc, isTauri } from '@tauri-apps/api/core'
import { AlertCircle, Check, CheckCircle2, Clapperboard, Expand, ImageIcon, RotateCcw, Settings2, Sparkles } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../../../shared/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { t } from '../../../../shared/i18n/locale'
import type { ImageBatchPartData, ImageItemRef } from '../../types'

export interface ImageGridProps {
  part: ImageBatchPartData
  isStreaming?: boolean
  onRegenerateScene?: (sceneId: string) => void
  onRegenerateFailedScenes?: (sceneIds: string[]) => void
  onAnimateScene?: (sceneId: string) => void
  onAnimateAllScenes?: () => void
  onApproveImages?: () => void
  onOpenProviderSettings?: () => void
}

function resolveAssetSrc(filePath?: string): string {
  if (!filePath) return ''
  if (/^(?:https?:|blob:|asset:|data:)/i.test(filePath)) {
    return filePath
  }
  return isTauri() ? convertFileSrc(filePath) : filePath
}

export const ImageGrid = memo(function ImageGrid({
  part,
  isStreaming = true,
  onRegenerateScene,
  onRegenerateFailedScenes,
  onAnimateScene,
  onAnimateAllScenes,
  onApproveImages,
  onOpenProviderSettings,
}: ImageGridProps) {
  const [previewItem, setPreviewItem] = useState<ImageItemRef | null>(null)
  const resolvedItems = part.items.map((item) => {
    if (item.status === 'pending' && !isStreaming) {
      return {
        ...item,
        status: 'error' as const,
        error: item.error || t('No se generó la imagen', 'Image was not generated'),
      }
    }
    return item
  })
  const readyCount = resolvedItems.filter((i) => i.status === 'ready').length
  const errorItems = resolvedItems.filter((i) => i.status === 'error')
  const errorCount = errorItems.length
  const retryItems = resolvedItems.filter((item) => item.status === 'error' || item.status === 'skipped')
  const skippedCount = retryItems.length - errorCount
  const gridCols = resolvedItems.length <= 1 ? 'grid-cols-1' : 'grid-cols-2'

  return (
    <>
      <Card className="mt-2 overflow-hidden border-border/70 bg-card/95 shadow-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-secondary/20 px-3 py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/12 text-primary">
              <ImageIcon size={11} />
            </span>
            <CardTitle className="truncate text-[11px] font-semibold">
              {t('Imágenes de escenas', 'Scene images')}
            </CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {errorCount > 0 && onOpenProviderSettings && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={onOpenProviderSettings}
                title={t('Cambiar modelo o revisar cuota en IA y Proveedores', 'Change model or check quota in AI Providers')}
                className="h-5 gap-1 px-1.5 text-[9px]"
              >
                <Settings2 size={9} />
                {t('Modelos', 'Models')}
              </Button>
            )}
            {retryItems.length > 0 && (onRegenerateFailedScenes || onRegenerateScene) && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  const ids = retryItems.map((failed) => failed.sceneId)
                  if (onRegenerateFailedScenes) {
                    onRegenerateFailedScenes(ids)
                  } else if (onRegenerateScene && ids[0]) {
                    onRegenerateScene(ids[0])
                  }
                }}
                className="h-5 gap-1 px-1.5 text-[9px]"
              >
                <RotateCcw size={9} />
                {t('Reintentar', 'Retry')}
              </Button>
            )}
            {errorCount > 0 && (
              <Badge variant="outline" className="border-destructive/40 bg-destructive/10 px-1.5 py-0 font-mono text-[9px] text-destructive">
                {errorCount} {errorCount === 1 ? t('fallo', 'failure') : t('fallos', 'failures')}
              </Badge>
            )}
            {skippedCount > 0 && (
              <Badge variant="outline">{skippedCount} {t('sin intentar', 'not attempted')}</Badge>
            )}
            <Badge
              variant="outline"
              className={
                readyCount === resolvedItems.length && resolvedItems.length > 0
                  ? 'border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0 font-mono text-[9px] text-emerald-600 dark:text-emerald-400'
                  : 'px-1.5 py-0 font-mono text-[9px]'
              }
            >
              {readyCount}/{resolvedItems.length}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className={`grid ${gridCols} gap-2 p-2.5`}>
          {resolvedItems.map((item, idx) => {
            const aspect = item.w && item.h ? `${item.w} / ${item.h}` : '4 / 3'
            const thumbSrc = resolveAssetSrc(item.thumbPath)
            const label = item.label || `${t('Escena', 'Scene')} ${idx + 1}`

            return (
              <div
                key={item.sceneId}
                className="group relative overflow-hidden rounded-lg border border-border/65 bg-secondary/30 transition-all duration-300"
                style={item.status === 'error' || item.status === 'skipped' ? { minHeight: 96 } : { aspectRatio: aspect }}
              >
                {item.status === 'ready' && thumbSrc ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      aria-label={`${t('Ver imagen', 'View image')} ${label}`}
                      className="block h-full w-full cursor-pointer border-0 bg-transparent p-0"
                    >
                      <img
                        src={thumbSrc}
                        alt={label}
                        width={item.w ?? 256}
                        height={item.h ?? 144}
                        loading="lazy"
                        decoding="async"
                        className="img-materialize h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </button>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2 py-1.5">
                      <span className="truncate text-[9.5px] font-medium text-white">{label}</span>
                      <div className="pointer-events-auto flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          title={t('Ver en grande', 'View full size')}
                          aria-label={t('Ver en grande', 'View full size')}
                          onClick={() => setPreviewItem(item)}
                          className="inline-flex size-5 items-center justify-center rounded-md bg-black/65 text-white hover:bg-black/85 cursor-pointer"
                        >
                          <Expand size={10} />
                        </button>
                        {onAnimateScene && (
                          <button
                            type="button"
                            title={t('Animar escena con Video IA', 'Animate scene with AI Video')}
                            aria-label={t('Animar escena con Video IA', 'Animate scene with AI Video')}
                            onClick={() => onAnimateScene(item.sceneId)}
                            className="inline-flex size-5 items-center justify-center rounded-md bg-primary/85 text-primary-foreground hover:bg-primary cursor-pointer"
                          >
                            <Clapperboard size={10} />
                          </button>
                        )}
                        {onRegenerateScene && (
                          <button
                            type="button"
                            title={t('Regenerar escena', 'Regenerate scene')}
                            aria-label={t('Regenerar escena', 'Regenerate scene')}
                            onClick={() => onRegenerateScene(item.sceneId)}
                            className="inline-flex size-5 items-center justify-center rounded-md bg-black/65 text-white hover:bg-black/85 cursor-pointer"
                          >
                            <RotateCcw size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                ) : item.status === 'error' || item.status === 'skipped' ? (
                  <div className="flex min-h-24 h-full w-full flex-col items-center justify-center gap-1.5 p-2 text-center">
                    <AlertCircle size={15} className={item.status === 'error' ? 'text-destructive' : 'text-muted-foreground'} />
                    <span className="truncate w-full text-[9.5px] font-semibold text-foreground">{label}</span>
                    <span
                      className="line-clamp-2 text-[10px] leading-tight text-muted-foreground"
                      title={item.error}
                    >
                      {item.error || t('No se pudo generar', 'Generation failed')}
                    </span>
                    {onRegenerateScene && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => onRegenerateScene(item.sceneId)}
                        className="mt-0.5 h-5 gap-1 px-1.5 text-[9px]"
                      >
                        <RotateCcw size={9} />
                        {t('Reintentar', 'Retry')}
                      </Button>
                    )}
                  </div>
                ) : (
                  <div
                    role="status"
                    aria-label={`${t('Generando', 'Generating')} ${label}`}
                    className="relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-br from-primary/[0.08] via-secondary/55 to-sky-500/[0.07] p-2.5"
                  >
                    <div
                      aria-hidden="true"
                      className="img-orb-a pointer-events-none absolute -left-6 -top-6 size-24 rounded-full bg-primary/25 blur-2xl"
                    />
                    <div
                      aria-hidden="true"
                      className="img-orb-b pointer-events-none absolute -bottom-6 -right-6 size-24 rounded-full bg-sky-400/25 blur-2xl"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 -translate-x-full animate-[shimmer_2.2s_infinite] bg-gradient-to-r from-transparent via-white/25 to-transparent"
                    />
                    <span className="relative flex size-8 items-center justify-center rounded-full border border-primary/25 bg-background/75 text-primary shadow-xs backdrop-blur-md">
                      <Sparkles size={14} className="animate-pulse" />
                    </span>
                    <div className="relative flex max-w-full flex-col items-center gap-0.5 rounded-full border border-border/50 bg-background/70 px-2.5 py-0.5 backdrop-blur-md">
                      <span className="truncate max-w-full text-[9.5px] font-semibold text-foreground/90">
                        {label}
                      </span>
                      <span className="text-[8.5px] text-muted-foreground shimmer">
                        {t('Creando imagen…', 'Creating image…')}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </CardContent>

        {!isStreaming && readyCount > 0 && (onApproveImages || onAnimateAllScenes || part.approved) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 bg-secondary/15 px-3 py-2">
            {part.approved ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-500">
                <CheckCircle2 size={12} />
                {t('Escenas aprobadas y montadas', 'Scenes approved & mounted')}
              </span>
            ) : (
              <span className="text-[10px] text-muted-foreground">
                {t('Aprueba las escenas para convertir a video o montar', 'Approve scenes to animate to video or mount')}
              </span>
            )}
            <div className="flex shrink-0 items-center gap-1.5">
              {onAnimateAllScenes && (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={onAnimateAllScenes}
                  className="h-6 gap-1 px-2 text-[10px]"
                >
                  <Clapperboard size={10} />
                  {t('Animar a Video IA', 'Animate to AI Video')}
                </Button>
              )}
              {!part.approved && onApproveImages && (
                <Button
                  type="button"
                  variant="primary"
                  size="xs"
                  onClick={onApproveImages}
                  className="h-6 gap-1 px-2.5 text-[10px]"
                >
                  <Check size={10} />
                  {t('Aprobar y montar', 'Approve & mount')}
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Full-size preview Dialog: only mounts & loads the full image while open */}
      <Dialog open={previewItem !== null} onOpenChange={(open) => !open && setPreviewItem(null)}>
        {previewItem && (
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between gap-2 text-sm">
                <span>{previewItem.label || previewItem.sceneId}</span>
                {previewItem.w && previewItem.h && (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {previewItem.w}×{previewItem.h}
                  </Badge>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[70vh] items-center justify-center overflow-hidden rounded-lg bg-black/50">
              <img
                src={resolveAssetSrc(previewItem.fullPath || previewItem.thumbPath)}
                alt={previewItem.label || previewItem.sceneId}
                decoding="async"
                className="max-h-[70vh] max-w-full object-contain"
              />
            </div>
            {(onAnimateScene || onRegenerateScene) && (
              <div className="flex items-center justify-end gap-1.5">
                {onAnimateScene && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      const sceneId = previewItem.sceneId
                      setPreviewItem(null)
                      onAnimateScene(sceneId)
                    }}
                    className="gap-1"
                  >
                    <Clapperboard size={11} />
                    {t('Animar con Video IA', 'Animate with AI Video')}
                  </Button>
                )}
                {onRegenerateScene && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      onRegenerateScene(previewItem.sceneId)
                      setPreviewItem(null)
                    }}
                    className="gap-1"
                  >
                    <RotateCcw size={11} />
                    {t('Regenerar esta escena', 'Regenerate this scene')}
                  </Button>
                )}
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  )
})
