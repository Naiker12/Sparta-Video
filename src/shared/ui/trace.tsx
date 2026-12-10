import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../lib/utils'

export function Trace({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="trace"
      className={cn('flex flex-col gap-1 text-[12px] leading-relaxed text-muted-foreground', className)}
      {...props}
    />
  )
}

interface TraceCollapsibleContextValue {
  open: boolean
  setOpen: (next: boolean) => void
}

const TraceCollapsibleContext = React.createContext<TraceCollapsibleContextValue | null>(null)

export interface TraceCollapsibleProps extends React.HTMLAttributes<HTMLDivElement> {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

export function TraceCollapsible({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  className,
  children,
  ...props
}: TraceCollapsibleProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen)
  const open = controlledOpen ?? uncontrolledOpen

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next)
      onOpenChange?.(next)
    },
    [controlledOpen, onOpenChange],
  )

  return (
    <TraceCollapsibleContext.Provider value={{ open, setOpen }}>
      <div
        data-slot="trace-collapsible"
        data-state={open ? 'open' : 'closed'}
        className={cn('flex flex-col', className)}
        {...props}
      >
        {children}
      </div>
    </TraceCollapsibleContext.Provider>
  )
}

export function TraceCollapsibleTrigger({
  className,
  children,
  onClick,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const ctx = React.useContext(TraceCollapsibleContext)
  return (
    <button
      type="button"
      data-slot="trace-collapsible-trigger"
      aria-expanded={ctx?.open}
      onClick={(e) => {
        onClick?.(e)
        if (!e.defaultPrevented && ctx) ctx.setOpen(!ctx.open)
      }}
      className={cn(
        'group inline-flex w-fit max-w-full items-center gap-1.5 rounded-md py-0.5 text-left text-muted-foreground transition-colors hover:text-foreground cursor-pointer',
        className,
      )}
      {...props}
    >
      {children}
      <ChevronDown
        size={12}
        className={cn(
          'shrink-0 text-muted-foreground/70 transition-transform duration-150 group-hover:text-foreground',
          ctx?.open && 'rotate-180',
        )}
      />
    </button>
  )
}

export function TraceCollapsibleContent({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const ctx = React.useContext(TraceCollapsibleContext)
  if (!ctx?.open) return null
  return (
    <div
      data-slot="trace-collapsible-content"
      className={cn(
        'trace-enter ml-[7px] mt-1 border-l border-border/80 pl-3.5 py-0.5 text-[11px] leading-relaxed text-muted-foreground',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export interface TraceLineProps extends React.HTMLAttributes<HTMLDivElement> {
  status?: 'running' | 'complete' | 'pending' | 'error'
}

export function TraceLine({ status, className, ...props }: TraceLineProps) {
  return (
    <div
      data-slot="trace-line"
      data-status={status}
      className={cn(
        'trace-enter inline-flex min-w-0 items-center gap-1.5 text-[11.5px] leading-snug',
        status === 'running' && 'text-foreground',
        status === 'pending' && 'text-muted-foreground/65',
        status === 'error' && 'text-destructive',
        className,
      )}
      {...props}
    />
  )
}

export function TraceIcon({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      data-slot="trace-icon"
      className={cn('inline-flex size-3.5 shrink-0 items-center justify-center text-muted-foreground', className)}
      {...props}
    />
  )
}

export function TraceTitle({
  running,
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { running?: boolean }) {
  return (
    <span
      data-slot="trace-title"
      className={cn(
        'truncate font-medium',
        running ? 'shimmer text-foreground' : 'text-foreground/85',
        className,
      )}
      {...props}
    />
  )
}

export function TraceDescription({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      data-slot="trace-description"
      className={cn('shrink-0 font-mono text-[10.5px] tabular-nums text-muted-foreground/80', className)}
      {...props}
    />
  )
}
