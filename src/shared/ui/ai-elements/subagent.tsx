import * as React from 'react'
import { Bot, TriangleAlert, CheckCircle2, CircleDot, LoaderCircle, XCircle } from 'lucide-react'
import { Badge } from '../badge'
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

export type SubagentStatus = 'pending' | 'running' | 'complete' | 'error' | 'warning'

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
  summary?: string
  task?: string
  status?: SubagentStatus
  steps?: SubagentStep[]
  defaultOpen?: boolean
}

/**
 * shadcn/ui AI Elements `Subagent` pattern built cleanly on `Trace` (no heavy Card box).
 */
export function Subagent({
  name,
  model,
  summary,
  task,
  status = 'running',
  steps = [],
  defaultOpen = true,
  className,
  children,
  ...props
}: SubagentProps) {
  const [liveElapsed, setLiveElapsed] = React.useState(0)

  React.useEffect(() => {
    if (status !== 'running') return
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      setLiveElapsed((Date.now() - startedAt) / 1000)
    }, 200)
    return () => window.clearInterval(timer)
  }, [status])

  return (
    <div
      data-slot="ai-subagent"
      data-status={status}
      className={cn('my-1.5 min-w-0', className)}
      {...props}
    >
      <Trace>
        <TraceCollapsible defaultOpen={defaultOpen}>
          <TraceCollapsibleTrigger className="min-w-0">
            <TraceLine status={status === 'warning' ? undefined : status} className="min-w-0">
              <TraceIcon>
                {status === 'running' ? (
                  <LoaderCircle size={13} className="animate-spin text-primary" />
                ) : status === 'complete' ? (
                  <CheckCircle2 size={13} className="text-emerald-500" />
                ) : status === 'warning' ? (
                  <TriangleAlert size={13} className="text-amber-500" />
                ) : status === 'error' ? (
                  <XCircle size={13} className="text-destructive" />
                ) : (
                  <Bot size={13} className="text-muted-foreground" />
                )}
              </TraceIcon>
              <TraceTitle running={status === 'running'}>{name}</TraceTitle>
              {(summary || model) && <TraceDescription className="min-w-0 shrink truncate">{summary || model}</TraceDescription>}
              {status === 'running' && liveElapsed > 0 && (
                <TraceDescription>{liveElapsed.toFixed(1)}s</TraceDescription>
              )}
            </TraceLine>
          </TraceCollapsibleTrigger>

          {status === 'running' && (
            <div className="ml-[7px] mt-1 h-[2px] w-48 max-w-full overflow-hidden rounded-full bg-primary/12">
              <div className="h-full w-1/3 rounded-full bg-primary/80 toast-indeterminate" />
            </div>
          )}

          <TraceCollapsibleContent className="space-y-1.5">
            {task && <p className="m-0 text-[10.5px] text-muted-foreground">{task}</p>}
            <Trace>
              {steps.map((step) => (
                <TraceLine key={step.id} status={step.status === 'warning' ? undefined : step.status} className="flex-wrap">
                  <TraceIcon>
                    {step.status === 'running' ? (
                      <LoaderCircle size={11} className="animate-spin text-primary" />
                    ) : step.status === 'complete' ? (
                      <CheckCircle2 size={11} className="text-emerald-500" />
                    ) : step.status === 'warning' ? (
                      <TriangleAlert size={11} className="text-amber-500" />
                    ) : step.status === 'error' ? (
                      <XCircle size={11} className="text-destructive" />
                    ) : (
                      <CircleDot size={10} className="text-muted-foreground/50" />
                    )}
                  </TraceIcon>
                  <TraceTitle running={step.status === 'running'} className="text-[11px] font-normal">
                    {step.label}
                  </TraceTitle>
                  {step.model && (
                    <Badge variant="outline" className="min-w-0 whitespace-normal break-words px-1.5 font-normal">
                      {step.model}
                    </Badge>
                  )}
                  {step.detail && <TraceDescription className="min-w-0 shrink whitespace-normal break-words">{step.detail}</TraceDescription>}
                </TraceLine>
              ))}
            </Trace>
            {children}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
    </div>
  )
}
