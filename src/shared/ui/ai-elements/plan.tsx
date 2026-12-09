import * as React from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Circle } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../card'

export const Plan = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <Card
      ref={ref}
      data-slot="ai-plan"
      className={cn('mt-2.5 gap-2.5 rounded-2xl border-border/85 bg-card/95 shadow-xs', className)}
      {...props}
    />
  ),
)
Plan.displayName = 'Plan'

export const PlanHeader = CardHeader
export const PlanTitle = CardTitle
export const PlanDescription = CardDescription
export const PlanAction = CardAction
export const PlanContent = CardContent
export const PlanFooter = CardFooter

export interface TaskProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string
  badge?: React.ReactNode
  defaultOpen?: boolean
}

export function Task({ title, badge, defaultOpen = true, children, className, ...props }: TaskProps) {
  const [open, setOpen] = React.useState(defaultOpen)
  return (
    <div
      data-slot="ai-task"
      className={cn('rounded-xl border border-border/75 bg-secondary/30 overflow-hidden', className)}
      {...props}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[10.5px] font-semibold text-foreground transition-colors hover:bg-secondary/60 cursor-pointer"
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          {open ? <ChevronDown size={12} className="shrink-0 text-muted-foreground" /> : <ChevronRight size={12} className="shrink-0 text-muted-foreground" />}
          <span className="truncate">{title}</span>
        </span>
        {badge && <span className="shrink-0">{badge}</span>}
      </button>
      {open && <div className="border-t border-border/70 px-2.5 py-2">{children}</div>}
    </div>
  )
}

export interface TaskItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  completed?: boolean
}

export function TaskItem({ completed = false, children, className, ...props }: TaskItemProps) {
  return (
    <button
      type="button"
      data-slot="ai-task-item"
      className={cn(
        'flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left text-[10.5px] leading-snug transition-colors hover:bg-secondary/60 cursor-pointer',
        className,
      )}
      {...props}
    >
      {completed ? (
        <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-500" />
      ) : (
        <Circle size={13} className="mt-0.5 shrink-0 text-muted-foreground/75" />
      )}
      <span className={completed ? 'line-through text-muted-foreground' : 'text-foreground'}>
        {children}
      </span>
    </button>
  )
}
