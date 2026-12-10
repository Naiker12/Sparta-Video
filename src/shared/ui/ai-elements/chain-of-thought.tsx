import * as React from 'react'
import { CheckCircle2, ChevronDown, CircleDot, LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '../trace'

export interface ChainOfThoughtProps extends React.HTMLAttributes<HTMLDivElement> {
  open?: boolean
}

/**
 * Rebuilt on shadcn/ui `Trace` (borderless inline trace instead of a heavy card box).
 */
export const ChainOfThought = React.forwardRef<HTMLDivElement, ChainOfThoughtProps>(
  ({ className, ...props }, ref) => (
    <div ref={ref} data-slot="ai-chain-of-thought" className={cn('min-w-0', className)} {...props} />
  ),
)
ChainOfThought.displayName = 'ChainOfThought'

export interface ChainOfThoughtHeaderProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isStreaming?: boolean
  elapsedSeconds?: number
  open?: boolean
}

export function ChainOfThoughtHeader({
  isStreaming = false,
  elapsedSeconds,
  open = true,
  children,
  className,
  ...props
}: ChainOfThoughtHeaderProps) {
  return (
    <button
      type="button"
      data-slot="ai-cot-header"
      className={cn(
        'group inline-flex max-w-full items-center gap-1.5 rounded-md py-0.5 text-left text-muted-foreground transition-colors hover:text-foreground cursor-pointer',
        className,
      )}
      {...props}
    >
      <TraceLine status={isStreaming ? 'running' : undefined} className="min-w-0">
        <TraceIcon>
          {isStreaming ? (
            <LoaderCircle size={13} className="animate-spin text-primary" />
          ) : (
            <CheckCircle2 size={13} className="text-muted-foreground" />
          )}
        </TraceIcon>
        <TraceTitle running={isStreaming}>{children}</TraceTitle>
        {elapsedSeconds !== undefined && <TraceDescription>{elapsedSeconds.toFixed(1)}s</TraceDescription>}
      </TraceLine>
      <ChevronDown
        size={12}
        className={cn(
          'shrink-0 text-muted-foreground/70 transition-transform duration-150 group-hover:text-foreground',
          open && 'rotate-180',
        )}
      />
    </button>
  )
}

export const ChainOfThoughtContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-cot-content"
      className={cn('ml-[7px] mt-1 space-y-1.5 border-l border-border/80 pl-3.5 py-0.5', className)}
      {...props}
    />
  ),
)
ChainOfThoughtContent.displayName = 'ChainOfThoughtContent'

export interface ChainOfThoughtStepProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string
  description?: string
  status?: 'pending' | 'active' | 'complete'
}

export function ChainOfThoughtStep({
  label,
  description,
  status = 'complete',
  className,
  ...props
}: ChainOfThoughtStepProps) {
  const mappedStatus = status === 'active' ? 'running' : status
  return (
    <Trace className={className} {...props}>
      <TraceLine status={mappedStatus} data-slot="ai-cot-step" data-status={status}>
        <TraceIcon>
          {status === 'complete' ? (
            <CheckCircle2 size={12} className="text-emerald-500" />
          ) : status === 'active' ? (
            <LoaderCircle size={12} className="animate-spin text-primary" />
          ) : (
            <CircleDot size={11} className="text-muted-foreground/45" />
          )}
        </TraceIcon>
        <TraceTitle running={status === 'active'} className="text-[11px] font-normal">
          {label}
        </TraceTitle>
        {description && <TraceDescription className="truncate">{description}</TraceDescription>}
      </TraceLine>
    </Trace>
  )
}
