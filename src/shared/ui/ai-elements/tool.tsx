import * as React from 'react'
import { CheckCircle2, Flag, LoaderCircle, Wrench, XCircle } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from '../button'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '../trace'

export type ToolState = 'pending' | 'running' | 'completed' | 'error'

export interface ToolProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string
  subtitle?: string
  state?: ToolState
  badge?: string
  defaultOpen?: boolean
}

/**
 * shadcn/ui AI Elements `Tool` pattern built cleanly on borderless `Trace`.
 * Renders a plain `TraceLine` when there is no expandable body, or a `TraceCollapsible`
 * when output/details are provided.
 */
export function Tool({
  title,
  subtitle,
  state = 'pending',
  badge,
  defaultOpen = false,
  children,
  className,
  ...props
}: ToolProps) {
  const isRunning = state === 'running'
  const traceStatus = state === 'completed' ? 'complete' : state
  const hasBody = Boolean(children)

  const line = (
    <TraceLine status={traceStatus} className="min-w-0">
      <TraceIcon>
        {isRunning ? (
          <LoaderCircle size={12} className="animate-spin text-primary" />
        ) : state === 'completed' ? (
          <CheckCircle2 size={12} className="text-emerald-500" />
        ) : state === 'error' ? (
          <XCircle size={12} className="text-destructive" />
        ) : (
          <Wrench size={11} className="text-muted-foreground" />
        )}
      </TraceIcon>
      <TraceTitle running={isRunning}>{title}</TraceTitle>
      {subtitle && subtitle !== title && (
        <TraceDescription className="truncate max-w-[140px]">{subtitle}</TraceDescription>
      )}
      {badge && <TraceDescription>{badge}</TraceDescription>}
    </TraceLine>
  )

  return (
    <div
      data-slot="ai-tool"
      data-state={state}
      className={cn('my-1.5 min-w-0', className)}
      {...props}
    >
      <Trace>
        {!hasBody ? (
          line
        ) : (
          <TraceCollapsible defaultOpen={defaultOpen}>
            <TraceCollapsibleTrigger className="min-w-0">{line}</TraceCollapsibleTrigger>
            <TraceCollapsibleContent>{children}</TraceCollapsibleContent>
          </TraceCollapsible>
        )}
      </Trace>
    </div>
  )
}

export interface CheckpointProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string
  actionLabel: string
  applied?: boolean
  onTrigger: () => void
}

/**
 * shadcn/ui AI Elements `Checkpoint` pattern: horizontal separator rule + label + action button.
 */
export function Checkpoint({ label, actionLabel, applied = false, onTrigger, className, ...props }: CheckpointProps) {
  return (
    <div
      data-slot="ai-checkpoint"
      className={cn('my-2.5 flex items-center gap-2', className)}
      {...props}
    >
      <div className="h-px flex-1 bg-border/70" aria-hidden="true" />
      <span className="inline-flex min-w-0 items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
        <Flag size={10} className={applied ? 'shrink-0 text-emerald-500' : 'shrink-0 text-primary'} />
        <span className="truncate">{label}</span>
      </span>
      <Button
        type="button"
        variant={applied ? 'secondary' : 'outline'}
        size="xs"
        onClick={onTrigger}
        className="h-5 shrink-0 gap-1 rounded-md px-2 text-[10px]"
      >
        {applied && <CheckCircle2 size={10} className="text-emerald-500" />}
        <span>{actionLabel}</span>
      </Button>
      <div className="h-px flex-1 bg-border/70" aria-hidden="true" />
    </div>
  )
}
