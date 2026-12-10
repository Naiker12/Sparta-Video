import * as React from 'react'
import { CheckCircle2, Circle, Route } from 'lucide-react'
import { cn } from '../../lib/utils'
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

interface PlanContextValue {
  isStreaming: boolean
}

const PlanContext = React.createContext<PlanContextValue>({ isStreaming: false })

export interface PlanProps extends React.HTMLAttributes<HTMLDivElement> {
  isStreaming?: boolean
  defaultOpen?: boolean
}

/**
 * shadcn/ui AI Elements `Plan` built on `Trace` + `TraceCollapsible` (no heavy Card box).
 */
export const Plan = React.forwardRef<HTMLDivElement, PlanProps>(
  ({ isStreaming = false, defaultOpen = true, className, children, ...props }, ref) => (
    <PlanContext.Provider value={{ isStreaming }}>
      <div ref={ref} data-slot="ai-plan" className={cn('my-2 min-w-0', className)} {...props}>
        <Trace>
          <TraceCollapsible defaultOpen={defaultOpen}>{children}</TraceCollapsible>
        </Trace>
      </div>
    </PlanContext.Provider>
  ),
)
Plan.displayName = 'Plan'

export function PlanHeader({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const { isStreaming } = React.useContext(PlanContext)
  // Separate PlanAction from trigger content so buttons never nest inside <button>
  const triggerChildren: React.ReactNode[] = []
  const actionChildren: React.ReactNode[] = []
  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child) && child.type === PlanAction) {
      actionChildren.push(child)
    } else {
      triggerChildren.push(child)
    }
  })

  return (
    <div className={cn('flex min-w-0 items-center justify-between gap-2', className)} {...props}>
      <TraceCollapsibleTrigger className="min-w-0 flex-1">
        <TraceLine status={isStreaming ? 'running' : undefined} className="min-w-0">
          <TraceIcon>
            <Route size={13} className="text-primary" />
          </TraceIcon>
          <span className="flex min-w-0 items-center gap-1.5">{triggerChildren}</span>
        </TraceLine>
      </TraceCollapsibleTrigger>
      {actionChildren.length > 0 && <div className="flex shrink-0 items-center gap-1">{actionChildren}</div>}
    </div>
  )
}

export function PlanTitle({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  const { isStreaming } = React.useContext(PlanContext)
  return <TraceTitle running={isStreaming} className={cn('text-[12px] font-medium', className)} {...props} />
}

export function PlanDescription({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <TraceDescription className={className} {...props} />
}

export function PlanAction({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="ai-plan-action" className={cn('flex shrink-0 items-center gap-1', className)} {...props} />
}

export function PlanContent({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <TraceCollapsibleContent className={cn('space-y-2 py-1', className)} {...props}>
      {children}
    </TraceCollapsibleContent>
  )
}

export function PlanFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="ai-plan-footer" className={cn('mt-2 pl-5', className)} {...props} />
}

export interface TaskProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string
  badge?: React.ReactNode
  defaultOpen?: boolean
}

export function Task({ title, badge, defaultOpen = true, children, className, ...props }: TaskProps) {
  return (
    <div data-slot="ai-task" className={cn('min-w-0', className)} {...props}>
      <Trace>
        <TraceCollapsible defaultOpen={defaultOpen}>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceTitle className="text-[11px] font-medium text-foreground/90">{title}</TraceTitle>
              {badge && <TraceDescription>{badge}</TraceDescription>}
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent className="py-1">{children}</TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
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
        'flex w-full items-start gap-2 rounded-md py-0.5 text-left text-[11px] leading-snug transition-colors hover:text-foreground cursor-pointer',
        className,
      )}
      {...props}
    >
      {completed ? (
        <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-500" />
      ) : (
        <Circle size={13} className="mt-0.5 shrink-0 text-muted-foreground/70" />
      )}
      <span className={completed ? 'line-through text-muted-foreground' : 'text-foreground/90'}>
        {children}
      </span>
    </button>
  )
}
