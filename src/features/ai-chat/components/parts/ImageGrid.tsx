import { memo, useState } from 'react'
import { convertFileSrc, isTauri } from '@tauri-apps/api/core'
import { AlertCircle, Expand, ImageIcon, RotateCcw, Sparkles } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../../../shared/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { t } from '../../../../shared/i18n/locale'
import type { ImageBatchPartData, ImageItemRef } from '../../types'

export interface ImageGridProps {
  part: ImageBatchPartData
  onRegenerateScene?: (sceneId: string) => void
}

function resolveAssetSrc(filePath?: string): string {
  if (!filePath) return ''
  if (/^(?:https?:|blob:|asset:|data:)/i.test(filePath)) {
    return filePath
  }
  return isTauri() ? convertFileSrc(filePath) : filePath
}

export const ImageGrid = memo(function ImageGrid({ part, onRegenerateScene }: ImageGridProps) {
  const [previewItem, setPreviewItem] = useState<ImageItemRef | null>(null)
  const readyCount = part.items.filter((i) => i.status === 'ready').length
  const errorCount = part.items.filter((i) => i.status === 'error').length
  const isVertical = part.items.some((i) => i.w && i.h && i.h > i.w)

  return (
    <>
      <Card className="mt-2 border-border/75 bg-card/90 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-1.5 pt-2.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <ImageIcon size={13} className="shrink-0 text-primary" />
            <CardTitle className="truncate text-[11.5px]">
              {t('Imágenes de escenas', 'Scene images')}
            </CardTitle>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {errorCount > 0 && (
              <Badge variant="outline" className="border-destructive/40 bg-destructive/10 px-1.5 py-0 font-mono text-[9px] text-destructive">
                {errorCount} {t('error', 'err')}
              </Badge>
            )}
            <Badge variant="outline" className="px-1.5 py-0 font-mono text-[9px]">
              {readyCount}/{part.items.length}
            </Badge>
          </div>
        </CardHeader>

        <CardContent
          className={
            isVertical
              ? 'grid grid-cols-2 gap-2 pb-2.5 pt-0 sm:grid-cols-4'
              : 'grid grid-cols-2 gap-2 pb-2.5 pt-0 sm:grid-cols-3'
          }
        >
          {part.items.map((item, idx) => {
            const aspect = item.w && item.h ? `${item.w} / ${item.h}` : '16 / 9'
            const thumbSrc = resolveAssetSrc(item.thumbPath)
            const label = item.label || `${t('Escena', 'Scene')} ${idx + 1}`

            return (
              <div
                key={item.sceneId}
                className="group relative overflow-hidden rounded-xl border border-border/70 bg-secondary/35 transition-all duration-300"
                style={{ aspectRatio: aspect }}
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
                        className="h-full w-full object-cover transition-all duration-500 animate-in fade-in zoom-in-95 group-hover:scale-[1.04]"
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
                ) : item.status === 'error' ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-destructive/[0.06] p-2 text-center">
                    <AlertCircle size={15} className="shrink-0 text-destructive" />
                    <span className="truncate w-full text-[9.5px] font-semibold text-foreground">{label}</span>
                    <span
                      className="line-clamp-2 text-[8.5px] leading-tight text-destructive/90"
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
                    className="relative flex h-full w-full flex-col items-center justify-center gap-1.5 overflow-hidden bg-gradient-to-br from-primary/[0.08] via-secondary/60 to-primary/[0.04] p-2"
                  >
                    <div className="pointer-events-none absolute inset-0 -translate-x-full animate-[shimmer_2s_infinite] bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                    <span className="relative flex size-7 items-center justify-center rounded-full bg-primary/12 text-primary animate-pulse">
                      <Sparkles size={13} />
                    </span>
                    <span className="relative truncate max-w-full text-[9.5px] font-medium text-foreground/85">
                      {label}
                    </span>
                    <span className="relative text-[8.5px] text-muted-foreground shimmer">
                      {t('Creando…', 'Creating…')}
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </CardContent>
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
            {onRegenerateScene && (
              <div className="flex justify-end">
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
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  )
})
