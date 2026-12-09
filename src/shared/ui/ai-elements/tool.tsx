import * as React from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Flag, Wrench } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Badge } from '../badge'
import { Button } from '../button'
import { Spinner } from '../spinner'

export type ToolState = 'pending' | 'running' | 'completed' | 'error'

export interface ToolProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string
  subtitle?: string
  state?: ToolState
  badge?: string
  defaultOpen?: boolean
}

export function Tool({
  title,
  subtitle,
  state = 'pending',
  badge,
  defaultOpen = true,
  children,
  className,
  ...props
}: ToolProps) {
  const [open, setOpen] = React.useState(defaultOpen)
  return (
    <div
      data-slot="ai-tool"
      data-state={state}
      className={cn(
        'mt-2.5 overflow-hidden rounded-2xl border border-border/85 bg-card/95 shadow-xs',
        className,
      )}
      {...props}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 bg-secondary/35 px-3 py-2 text-left transition-colors hover:bg-secondary/60 cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/12 text-primary">
            {state === 'running' ? (
              <Spinner className="size-3" />
            ) : state === 'completed' ? (
              <CheckCircle2 size={12} className="text-emerald-500" />
            ) : (
              <Wrench size={11} />
            )}
          </span>
          <div className="min-w-0">
            <div className="truncate text-[11.5px] font-semibold leading-tight text-foreground">{title}</div>
            {subtitle && <div className="truncate text-[9.5px] text-muted-foreground">{subtitle}</div>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {badge && (
            <Badge variant="outline" className="border-primary/30 bg-primary/10 px-1.5 py-0 text-[9px] text-foreground">
              {badge}
            </Badge>
          )}
          {open ? <ChevronDown size={12} className="text-muted-foreground" /> : <ChevronRight size={12} className="text-muted-foreground" />}
        </div>
      </button>
      {open && <div className="border-t border-border/70 p-2.5">{children}</div>}
    </div>
  )
}

export interface CheckpointProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string
  actionLabel: string
  applied?: boolean
  onTrigger: () => void
}

export function Checkpoint({ label, actionLabel, applied = false, onTrigger, className, ...props }: CheckpointProps) {
  return (
    <div
      data-slot="ai-checkpoint"
      className={cn(
        'mt-2 flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-secondary/45 px-2.5 py-1.5',
        className,
      )}
      {...props}
    >
      <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
        <Flag size={11} className={applied ? 'shrink-0 text-emerald-500' : 'shrink-0 text-primary'} />
        <span className="truncate">{label}</span>
      </span>
      <Button
        type="button"
        variant={applied ? 'secondary' : 'primary'}
        size="xs"
        onClick={onTrigger}
        className="h-6 shrink-0 gap-1 rounded-md px-2.5 text-[10.5px]"
      >
        {applied && <CheckCircle2 size={11} className="text-emerald-500" />}
        <span>{actionLabel}</span>
      </Button>
    </div>
  )
}
