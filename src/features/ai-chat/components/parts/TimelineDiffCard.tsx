import { memo, useState } from 'react'
import { CheckCircle2, GitCompare, RotateCcw } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent } from '../../../../shared/ui/card'
import { t } from '../../../../shared/i18n/locale'
import type { TimelineDiffPartData } from '../../types'

export interface TimelineDiffCardProps {
  part: TimelineDiffPartData
  onUndo?: (checkpointId: string) => void
}

export const TimelineDiffCard = memo(function TimelineDiffCard({
  part,
  onUndo,
}: TimelineDiffCardProps) {
  const [undoneLocal, setUndoneLocal] = useState(Boolean(part.undone))
  const isUndone = part.undone ?? undoneLocal

  const handleUndo = () => {
    if (isUndone || !onUndo) return
    onUndo(part.checkpointId)
    setUndoneLocal(true)
  }

  return (
    <Card className="mt-2 border-primary/25 bg-card shadow-xs">
      <CardContent className="flex flex-wrap items-center justify-between gap-2 py-2">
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
                <Badge variant="outline" className="border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0 font-mono text-[9px] text-emerald-500">
                  +{part.added} {t('añadidos', 'added')}
                </Badge>
              )}
              {part.changed > 0 && (
                <Badge variant="outline" className="border-amber-500/35 bg-amber-500/10 px-1.5 py-0 font-mono text-[9px] text-amber-500">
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

        {onUndo && !isUndone && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleUndo}
            className="h-6 shrink-0 gap-1 px-2 text-[10px]"
          >
            <RotateCcw size={10} />
            {t('Deshacer', 'Undo')}
          </Button>
        )}
      </CardContent>
    </Card>
  )
})
