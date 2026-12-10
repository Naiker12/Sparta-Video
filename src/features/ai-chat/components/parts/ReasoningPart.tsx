import { memo, useEffect, useState } from 'react'
import { Square } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtStep,
} from '../../../../shared/ui/ai-elements'
import { t } from '../../../../shared/i18n/locale'
import type { ChatPhase } from '../../events'
import type { ReasoningPartData } from '../../types'

function getPhaseLabel(phase: ChatPhase): string {
  switch (phase) {
    case 'readingContext':
      return t('Leyendo contexto del proyecto', 'Reading project context')
    case 'waitingProvider':
      return t('Esperando respuesta del modelo', 'Waiting for model response')
    case 'generating':
      return t('Generando respuesta', 'Generating response')
    case 'validating':
      return t('Validando propuesta', 'Validating proposal')
  }
}

export interface ReasoningPartProps {
  part: ReasoningPartData
  activeModelLabel?: string
  onStop?: () => void
}

export const ReasoningPart = memo(function ReasoningPart({
  part,
  activeModelLabel,
  onStop,
}: ReasoningPartProps) {
  const isStreaming = Boolean(part.isStreaming)
  const [open, setOpen] = useState(isStreaming)
  const [liveElapsed, setLiveElapsed] = useState(0)

  useEffect(() => {
    if (!isStreaming) return
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      setLiveElapsed((Date.now() - startedAt) / 1000)
    }, 250)
    return () => window.clearInterval(timer)
  }, [isStreaming])

  if (!isStreaming && !part.text.trim() && part.phases.length === 0) {
    return null
  }

  const latestPhase = part.phases[part.phases.length - 1]
  const title = isStreaming
    ? getPhaseLabel(latestPhase?.phase ?? 'waitingProvider')
    : t('Razonamiento del modelo', 'Model reasoning')

  const displayedElapsed = isStreaming ? liveElapsed : part.elapsedSeconds

  return (
    <div role={isStreaming ? 'status' : undefined} aria-live={isStreaming ? 'polite' : undefined} className="mb-2">
      <ChainOfThought open={open} className={isStreaming ? undefined : 'border-border/70 bg-secondary/20'}>
        <div className="flex items-center">
          <ChainOfThoughtHeader
            isStreaming={isStreaming}
            elapsedSeconds={displayedElapsed}
            open={open}
            onClick={() => setOpen((prev) => !prev)}
            className={isStreaming ? 'flex-1' : 'flex-1 py-1.5'}
          >
            <span className="inline-flex items-center gap-1.5">
              <span>{title}</span>
              {isStreaming && activeModelLabel && (
                <Badge
                  variant="outline"
                  className="border-primary/35 bg-primary/10 px-1.5 py-0 font-mono text-[9px] text-primary"
                >
                  {activeModelLabel}
                </Badge>
              )}
            </span>
          </ChainOfThoughtHeader>
          {isStreaming && onStop && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onStop()
              }}
              className="mr-2.5 inline-flex items-center gap-1 rounded border border-border bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-destructive/20 hover:text-destructive cursor-pointer"
            >
              <Square size={9} />
              {t('Detener', 'Stop')}
            </button>
          )}
        </div>
        {open && (
          <ChainOfThoughtContent className={isStreaming ? undefined : 'py-2'}>
            {part.phases.map((step, idx) => {
              const isLast = idx === part.phases.length - 1
              return (
                <ChainOfThoughtStep
                  key={`${step.phase}-${idx}`}
                  label={getPhaseLabel(step.phase)}
                  description={step.detail}
                  status={isStreaming && isLast ? 'active' : 'complete'}
                />
              )
            })}
            {part.text.trim().length > 0 && (
              <div className="mt-1 max-h-44 overflow-y-auto whitespace-pre-wrap rounded border border-border/60 bg-muted/40 px-2 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
                {part.text}
              </div>
            )}
            {part.usage && (part.usage.input_tokens > 0 || part.usage.output_tokens > 0) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 border-t border-border/50 pt-1.5 font-mono text-[9.5px] text-muted-foreground">
                <span>in: {part.usage.input_tokens}</span>
                <span>out: {part.usage.output_tokens}</span>
                {part.usage.ms_to_first_token > 0 && <span>TTFT: {part.usage.ms_to_first_token}ms</span>}
              </div>
            )}
          </ChainOfThoughtContent>
        )}
      </ChainOfThought>
    </div>
  )
})
