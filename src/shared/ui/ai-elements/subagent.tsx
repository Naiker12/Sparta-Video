import * as React from 'react'
import { Bot, CheckCircle2, CircleDot, XCircle } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Badge } from '../badge'
import { Spinner } from '../spinner'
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

export type SubagentStatus = 'pending' | 'running' | 'complete' | 'error'

export interface SubagentStep {
  id: string
  label: string
  model?: string
  detail?: string
  status: SubagentStatus
}

export interface SubagentProps extends React.HTMLAttributes<HTMLDivElement> {
  name: string
  model?: string
  task?: string
  status?: SubagentStatus
  steps?: SubagentStep[]
  defaultOpen?: boolean
}

/**
 * shadcn/ui AI Elements `Subagent` pattern built on `Trace`.
 * Displays a subagent run with its assigned model, live task, and expandable steps.
 */
export function Subagent({
  name,
  model,
  task,
  status = 'running',
  steps = [],
  defaultOpen = true,
  className,
  children,
  ...props
}: SubagentProps) {
  return (
    <div
      data-slot="ai-subagent"
      data-status={status}
      className={cn(
        'rounded-xl border border-border/80 bg-card/90 px-3 py-2 shadow-xs',
        status === 'running' && 'border-primary/35',
        status === 'error' && 'border-destructive/40',
        className,
      )}
      {...props}
    >
      <Trace>
        <TraceCollapsible defaultOpen={defaultOpen}>
          <TraceCollapsibleTrigger className="w-full justify-between">
            <span className="flex min-w-0 items-center gap-1.5">
              <TraceIcon>
                {status === 'running' ? (
                  <Spinner className="size-3 text-primary" />
                ) : status === 'complete' ? (
                  <CheckCircle2 size={12} className="text-emerald-500" />
                ) : status === 'error' ? (
                  <XCircle size={12} className="text-destructive" />
                ) : (
                  <Bot size={12} className="text-muted-foreground" />
                )}
              </TraceIcon>
              <TraceTitle running={status === 'running'} className="text-[11.5px]">
                {name}
              </TraceTitle>
              {model && (
                <Badge
                  variant="outline"
                  className="ml-1 shrink-0 border-primary/30 bg-primary/10 px-1.5 py-0 font-mono text-[9px] text-primary"
                >
                  {model}
                </Badge>
              )}
            </span>
          </TraceCollapsibleTrigger>

          <TraceCollapsibleContent className="space-y-1.5">
            {task && <p className="m-0 text-[10.5px] text-muted-foreground">{task}</p>}
            {steps.map((step) => (
              <TraceLine key={step.id} status={step.status}>
                <TraceIcon>
                  {step.status === 'running' ? (
                    <Spinner className="size-2.5 text-primary" />
                  ) : step.status === 'complete' ? (
                    <CheckCircle2 size={11} className="text-emerald-500" />
                  ) : step.status === 'error' ? (
                    <XCircle size={11} className="text-destructive" />
                  ) : (
                    <CircleDot size={10} className="text-muted-foreground/50" />
                  )}
                </TraceIcon>
                <TraceTitle running={step.status === 'running'} className="text-[10.5px]">
                  {step.label}
                </TraceTitle>
                {step.model && (
                  <Badge variant="secondary" className="px-1 py-0 font-mono text-[8.5px]">
                    {step.model}
                  </Badge>
                )}
                {step.detail && <TraceDescription className="truncate">{step.detail}</TraceDescription>}
              </TraceLine>
            ))}
            {children}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
    </div>
  )
}
