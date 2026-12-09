import { memo, useState } from 'react'
import { convertFileSrc, isTauri } from '@tauri-apps/api/core'
import { AlertCircle, Expand, ImageIcon, RotateCcw } from 'lucide-react'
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

  return (
    <>
      <Card className="mt-2 border-border/75 bg-card shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-1.5 pt-2.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <ImageIcon size={13} className="shrink-0 text-primary" />
            <CardTitle className="truncate text-[11.5px]">
              {t('Imágenes de escenas', 'Scene images')}
            </CardTitle>
          </div>
          <Badge variant="outline" className="px-1.5 py-0 font-mono text-[9px]">
            {readyCount}/{part.items.length}
          </Badge>
        </CardHeader>

        <CardContent className="grid grid-cols-2 gap-2 pb-2.5 pt-0 sm:grid-cols-3">
          {part.items.map((item, idx) => {
            const aspect = item.w && item.h ? `${item.w} / ${item.h}` : '16 / 9'
            const thumbSrc = resolveAssetSrc(item.thumbPath)
            const label = item.label || `${t('Escena', 'Scene')} ${idx + 1}`

            return (
              <div
                key={item.sceneId}
                className="group relative overflow-hidden rounded-lg border border-border/70 bg-secondary/35"
                style={{ aspectRatio: aspect }}
              >
                {item.status === 'ready' && thumbSrc ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      aria-label={`${t('Ver imagen', 'View image')} ${label}`}
                      className="block h-full w-full cursor-pointer p-0 border-0 bg-transparent"
                    >
                      <img
                        src={thumbSrc}
                        alt={label}
                        width={item.w ?? 256}
                        height={item.h ?? 144}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </button>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-1.5 py-1">
                      <span className="truncate text-[9px] font-medium text-white">{label}</span>
                      <div className="pointer-events-auto flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          title={t('Ver en grande', 'View full size')}
                          aria-label={t('Ver en grande', 'View full size')}
                          onClick={() => setPreviewItem(item)}
                          className="inline-flex size-5 items-center justify-center rounded bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                        >
                          <Expand size={10} />
                        </button>
                        {onRegenerateScene && (
                          <button
                            type="button"
                            title={t('Regenerar escena', 'Regenerate scene')}
                            aria-label={t('Regenerar escena', 'Regenerate scene')}
                            onClick={() => onRegenerateScene(item.sceneId)}
                            className="inline-flex size-5 items-center justify-center rounded bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                          >
                            <RotateCcw size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                ) : item.status === 'error' ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center">
                    <AlertCircle size={14} className="text-destructive" />
                    <span className="text-[9.5px] text-destructive">{t('Error', 'Error')}</span>
                    {onRegenerateScene && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => onRegenerateScene(item.sceneId)}
                        className="h-5 gap-1 px-1.5 text-[9px]"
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
                    className="flex h-full w-full animate-pulse flex-col items-center justify-center gap-1 bg-muted/60 p-2"
                  >
                    <ImageIcon size={14} className="text-muted-foreground/50" />
                    <span className="truncate text-[9px] text-muted-foreground">{label}</span>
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
