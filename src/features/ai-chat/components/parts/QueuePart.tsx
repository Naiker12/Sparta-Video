import { memo } from 'react'
import { CheckCircle2, Circle, ListChecks, LoaderCircle, Square, XCircle } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent } from '../../../../shared/ui/card'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '../../../../shared/ui/trace'
import { t } from '../../../../shared/i18n/locale'
import type { ExportPartData, TaskQueuePartData } from '../../types'

export interface QueuePartProps {
  part: TaskQueuePartData
  onCancel?: () => void
}

/**
 * Built on shadcn/ui `Trace` (borderless task queue, no Card box).
 */
export const QueuePart = memo(function QueuePart({ part, onCancel }: QueuePartProps) {
  const doneCount = part.tasks.filter((task) => task.status === 'done').length
  const isRunning = part.tasks.some((task) => task.status === 'running')

  return (
    <div className="my-1.5 min-w-0">
      <Trace>
        <TraceCollapsible defaultOpen>
          <div className="flex items-center justify-between gap-2">
            <TraceCollapsibleTrigger className="min-w-0">
              <TraceLine status={isRunning ? 'running' : 'complete'} className="min-w-0">
                <TraceIcon>
                  {isRunning ? (
                    <LoaderCircle size={12} className="animate-spin text-primary" />
                  ) : (
                    <ListChecks size={12} className="text-muted-foreground" />
                  )}
                </TraceIcon>
                <TraceTitle running={isRunning}>{part.title}</TraceTitle>
                <TraceDescription>
                  {doneCount}/{part.tasks.length}
                </TraceDescription>
              </TraceLine>
            </TraceCollapsibleTrigger>
            {isRunning && onCancel && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={onCancel}
                className="h-5 shrink-0 gap-1 px-1.5 text-[9.5px] text-destructive hover:bg-destructive/15"
              >
                <Square size={9} />
                {t('Cancelar', 'Cancel')}
              </Button>
            )}
          </div>
          <TraceCollapsibleContent>
            <Trace>
              {part.tasks.map((task) => (
                <TraceLine
                  key={task.id}
                  status={task.status === 'done' ? 'complete' : task.status}
                >
                  <TraceIcon>
                    {task.status === 'running' ? (
                      <LoaderCircle size={11} className="animate-spin text-primary" />
                    ) : task.status === 'done' ? (
                      <CheckCircle2 size={11} className="text-emerald-500" />
                    ) : task.status === 'error' ? (
                      <XCircle size={11} className="text-destructive" />
                    ) : (
                      <Circle size={10} className="text-muted-foreground/50" />
                    )}
                  </TraceIcon>
                  <TraceTitle running={task.status === 'running'} className="text-[11px] font-normal">
                    {task.label}
                  </TraceTitle>
                  {task.pct !== undefined && (
                    <TraceDescription>{Math.round(task.pct)}%</TraceDescription>
                  )}
                </TraceLine>
              ))}
            </Trace>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
    </div>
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
