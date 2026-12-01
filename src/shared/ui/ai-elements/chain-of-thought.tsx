import * as React from 'react'
import { Brain, CheckCircle2, ChevronDown, ChevronRight, CircleDot } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Badge } from '../badge'
import { Spinner } from '../spinner'

export interface ChainOfThoughtProps extends React.HTMLAttributes<HTMLDivElement> {
  open?: boolean
}

export const ChainOfThought = React.forwardRef<HTMLDivElement, ChainOfThoughtProps>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-chain-of-thought"
      className={cn(
        'rounded-xl border border-primary/25 bg-card/95 shadow-sm overflow-hidden',
        className,
      )}
      {...props}
    />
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
        'flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-secondary/40 cursor-pointer',
        className,
      )}
      {...props}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/12 text-primary">
          {isStreaming ? <Spinner className="size-3" /> : <Brain size={12} />}
        </span>
        <span className={cn('truncate text-[11.5px] font-semibold text-foreground', isStreaming && 'shimmer')}>
          {children}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {elapsedSeconds !== undefined && (
          <Badge variant="outline" className="border-border/80 bg-secondary/50 font-mono text-[9.5px] text-muted-foreground">
            {elapsedSeconds.toFixed(1)}s
          </Badge>
        )}
        {open ? <ChevronDown size={13} className="text-muted-foreground" /> : <ChevronRight size={13} className="text-muted-foreground" />}
      </span>
    </button>
  )
}

export const ChainOfThoughtContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-cot-content"
      className={cn('space-y-1.5 border-t border-border/70 px-3 py-2.5', className)}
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
  return (
    <div
      data-slot="ai-cot-step"
      data-status={status}
      className={cn('flex items-start gap-2 text-[11px] leading-snug', className)}
      {...props}
    >
      <span className="mt-0.5 shrink-0">
        {status === 'complete' ? (
          <CheckCircle2 size={13} className="text-emerald-500" />
        ) : status === 'active' ? (
          <Spinner className="size-3 text-primary" />
        ) : (
          <CircleDot size={12} className="text-muted-foreground/45" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <span
          className={cn(
            'block font-medium',
            status === 'active'
              ? 'text-foreground shimmer shimmer-slow'
              : status === 'complete'
                ? 'text-foreground/85'
                : 'text-muted-foreground/65',
          )}
        >
          {label}
        </span>
        {description && <span className="block text-[10px] text-muted-foreground">{description}</span>}
      </div>
    </div>
  )
}
