import * as React from 'react'
import { CheckCircle2, Circle, AlertCircle } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Spinner } from '../spinner'

export const Queue = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-queue"
      className={cn('space-y-2 rounded-xl border border-border/80 bg-card/70 p-2.5', className)}
      {...props}
    />
  ),
)
Queue.displayName = 'Queue'

export const QueueHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-queue-header"
      className={cn('flex items-center justify-between gap-2 px-0.5', className)}
      {...props}
    />
  ),
)
QueueHeader.displayName = 'QueueHeader'

export const QueueList = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} data-slot="ai-queue-list" className={cn('space-y-2', className)} {...props} />
  ),
)
QueueList.displayName = 'QueueList'

export function QueueItemIndicator({ status }: { status: 'idle' | 'queued' | 'generating' | 'done' | 'error' }) {
  if (status === 'done') return <CheckCircle2 size={14} className="shrink-0 text-emerald-500" />
  if (status === 'generating' || status === 'queued') return <Spinner className="size-3.5 shrink-0 text-primary" />
  if (status === 'error') return <AlertCircle size={14} className="shrink-0 text-destructive" />
  return <Circle size={13} className="shrink-0 text-muted-foreground/60" />
}
