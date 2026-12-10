import { memo, useState } from 'react'
import { CheckCircle2, Download, GitCompare, Play, RotateCcw } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent } from '../../../../shared/ui/card'
import { t } from '../../../../shared/i18n/locale'
import type { TimelineDiffPartData } from '../../types'

export interface TimelineDiffCardProps {
  part: TimelineDiffPartData
  onUndo?: (checkpointId: string) => void
  onPlay?: () => void
  onExport?: () => void
}

export const TimelineDiffCard = memo(function TimelineDiffCard({
  part,
  onUndo,
  onPlay,
  onExport,
}: TimelineDiffCardProps) {
  const [undoneLocal, setUndoneLocal] = useState(Boolean(part.undone))
  const isUndone = part.undone ?? undoneLocal

  const handleUndo = () => {
    if (isUndone || !onUndo) return
    onUndo(part.checkpointId)
    setUndoneLocal(true)
  }

  return (
    <Card className="mt-2 border-primary/25 bg-card/95 shadow-xs">
      <CardContent className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/12 text-primary">
            {isUndone ? <CheckCircle2 size={12} className="text-muted-foreground" /> : <GitCompare size={12} />}
          </span>
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold text-foreground">
              {isUndone
                ? t('Cambios deshechos en timeline', 'Timeline changes undone')
                : t('Cambios aplicados al timeline', 'Changes applied to timeline')}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
              {part.added > 0 && (
                <Badge variant="outline" className="border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0 font-mono text-[9px] text-emerald-600 dark:text-emerald-400">
                  +{part.added} {t('añadidos', 'added')}
                </Badge>
              )}
              {part.changed > 0 && (
                <Badge variant="outline" className="border-amber-500/35 bg-amber-500/10 px-1.5 py-0 font-mono text-[9px] text-amber-600 dark:text-amber-400">
                  ~{part.changed} {t('editados', 'changed')}
                </Badge>
              )}
              {part.removed > 0 && (
                <Badge variant="outline" className="border-destructive/35 bg-destructive/10 px-1.5 py-0 font-mono text-[9px] text-destructive">
                  -{part.removed} {t('eliminados', 'removed')}
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {!isUndone && onPlay && (
            <Button
              type="button"
              variant="primary"
              size="xs"
              onClick={onPlay}
              className="h-6 gap-1 px-2 text-[10px]"
            >
              <Play size={10} />
              {t('Reproducir', 'Play')}
            </Button>
          )}
          {!isUndone && onExport && (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={onExport}
              className="h-6 gap-1 px-2 text-[10px]"
            >
              <Download size={10} />
              {t('Exportar', 'Export')}
            </Button>
          )}
          {onUndo && !isUndone && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleUndo}
              className="h-6 gap-1 px-2 text-[10px]"
            >
              <RotateCcw size={10} />
              {t('Deshacer', 'Undo')}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
})
