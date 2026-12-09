import { memo } from 'react'
import { CheckCircle2, Circle, Square, XCircle } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../../../shared/ui/card'
import { Spinner } from '../../../../shared/ui/spinner'
import { t } from '../../../../shared/i18n/locale'
import type { ExportPartData, TaskQueuePartData } from '../../types'

export interface QueuePartProps {
  part: TaskQueuePartData
  onCancel?: () => void
}

export const QueuePart = memo(function QueuePart({ part, onCancel }: QueuePartProps) {
  const doneCount = part.tasks.filter((task) => task.status === 'done').length
  const isRunning = part.tasks.some((task) => task.status === 'running')

  return (
    <Card className="mt-2 border-border/75 bg-card shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-1.5 pt-2.5">
        <CardTitle className="truncate text-[11px]">{part.title}</CardTitle>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge variant="outline" className="px-1.5 py-0 font-mono text-[9px]">
            {doneCount}/{part.tasks.length}
          </Badge>
          {isRunning && onCancel && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onCancel}
              className="h-5 gap-1 px-1.5 text-[9.5px] text-destructive hover:bg-destructive/15"
            >
              <Square size={9} />
              {t('Cancelar', 'Cancel')}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-1.5 pb-2.5 pt-0">
        {part.tasks.map((task) => (
          <div key={task.id} className="space-y-0.5">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="flex min-w-0 items-center gap-1.5">
                {task.status === 'running' ? (
                  <Spinner className="size-3 shrink-0 text-primary" />
                ) : task.status === 'done' ? (
                  <CheckCircle2 size={11} className="shrink-0 text-emerald-500" />
                ) : task.status === 'error' ? (
                  <XCircle size={11} className="shrink-0 text-destructive" />
                ) : (
                  <Circle size={10} className="shrink-0 text-muted-foreground/50" />
                )}
                <span className="truncate text-foreground">{task.label}</span>
              </span>
              {task.pct !== undefined && (
                <span className="shrink-0 font-mono text-[9px] text-muted-foreground">
                  {Math.round(task.pct)}%
                </span>
              )}
            </div>
            {task.status === 'running' && task.pct !== undefined && (
              <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, task.pct))}%` }}
                />
              </div>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
})

export interface ExportCardProps {
  part: ExportPartData
  onCancel?: (jobId: string) => void
}

export const ExportCard = memo(function ExportCard({ part, onCancel }: ExportCardProps) {
  const pct = Math.min(100, Math.max(0, Math.round(part.pct)))
  return (
    <Card className="mt-2 border-border/75 bg-card shadow-xs">
      <CardContent className="space-y-1.5 py-2.5">
        <div className="flex items-center justify-between gap-2 text-[10.5px]">
          <span className="font-semibold text-foreground">
            {part.status === 'completed'
              ? t('Exportación completada', 'Export completed')
              : part.status === 'cancelled'
                ? t('Exportación cancelada', 'Export cancelled')
                : part.status === 'error'
                  ? t('Error al exportar', 'Export failed')
                  : t('Exportando vídeo…', 'Exporting video…')}
          </span>
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[9px]">
              {pct}%
            </Badge>
            {part.status === 'running' && onCancel && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onCancel(part.jobId)}
                className="h-5 gap-1 px-1.5 text-[9.5px] text-destructive hover:bg-destructive/15"
              >
                <Square size={9} />
                {t('Cancelar', 'Cancel')}
              </Button>
            )}
          </div>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
        {part.outputPath && (
          <div className="truncate font-mono text-[9.5px] text-muted-foreground">{part.outputPath}</div>
        )}
      </CardContent>
    </Card>
  )
})
