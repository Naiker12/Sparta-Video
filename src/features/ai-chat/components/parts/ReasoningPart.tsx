import { memo, useEffect, useRef, useState } from 'react'
import { CheckCircle2, LoaderCircle, Sparkles } from 'lucide-react'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '../../../../shared/ui/trace'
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

/**
 * Built directly on shadcn/ui `Trace` + `TraceCollapsible` (no heavy card box):
 * - Opens while streaming with live animated progress hairline & blinking cursor.
 * - Stays visible and open by default when real thinking text exists (so reasoning never vanishes),
 *   and stays expandable with phases + model + token metrics when finished.
 */
export const ReasoningPart = memo(function ReasoningPart({
  part,
  activeModelLabel,
}: ReasoningPartProps) {
  const isStreaming = Boolean(part.isStreaming)
  const [userOpen, setUserOpen] = useState<boolean | undefined>(undefined)
  const [liveElapsed, setLiveElapsed] = useState(0)
  const thoughtBoxRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!isStreaming) return
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      setLiveElapsed((Date.now() - startedAt) / 1000)
    }, 200)
    return () => window.clearInterval(timer)
  }, [isStreaming])

  useEffect(() => {
    if (isStreaming && thoughtBoxRef.current) {
      thoughtBoxRef.current.scrollTop = thoughtBoxRef.current.scrollHeight
    }
  }, [isStreaming, part.text])

  const hasText = part.text.trim().length > 0
  const hasDetails = hasText || part.phases.length > 0

  if (!isStreaming && !hasDetails) {
    return null
  }

  const latestPhase = part.phases[part.phases.length - 1]
  const displayedElapsed = isStreaming ? liveElapsed : part.elapsedSeconds
  const elapsedLabel = displayedElapsed !== undefined ? `${displayedElapsed.toFixed(1)}s` : undefined

  const title = isStreaming
    ? hasText
      ? t('Razonando y organizando…', 'Reasoning & planning…')
      : latestPhase
        ? getPhaseLabel(latestPhase.phase)
        : t('Pensando…', 'Thinking…')
    : elapsedLabel
      ? t(`Pensó ${elapsedLabel}`, `Thought for ${elapsedLabel}`)
      : t('Razonamiento', 'Thought')

  // Keep model label visible both during streaming and after completion
  const waitingDetail = part.phases.find((p) => p.phase === 'waitingProvider')?.detail
  const modelHint = waitingDetail || activeModelLabel
  const defaultExpanded = isStreaming || hasText

  const headerLine = (
    <TraceLine status={isStreaming ? 'running' : undefined} className="min-w-0">
      <TraceIcon>
        {isStreaming ? (
          <LoaderCircle size={13} className="animate-spin text-primary" />
        ) : hasText ? (
          <Sparkles size={12} className="text-primary/80" />
        ) : (
          <CheckCircle2 size={13} className="text-emerald-500" />
        )}
      </TraceIcon>
      <TraceTitle running={isStreaming}>{title}</TraceTitle>
      {modelHint && <TraceDescription className="truncate max-w-[140px]">{modelHint}</TraceDescription>}
      {isStreaming && elapsedLabel && <TraceDescription>{elapsedLabel}</TraceDescription>}
      {!isStreaming && part.phases.length > 0 && (
        <TraceDescription>
          {part.phases.length} {t('pasos', 'steps')}
        </TraceDescription>
      )}
    </TraceLine>
  )

  return (
    <div
      role={isStreaming ? 'status' : undefined}
      aria-live={isStreaming ? 'polite' : undefined}
      className="mb-2 min-w-0"
    >
      <Trace>
        {!hasDetails ? (
          headerLine
        ) : (
          <TraceCollapsible open={userOpen ?? defaultExpanded} onOpenChange={setUserOpen}>
            <TraceCollapsibleTrigger className="min-w-0">{headerLine}</TraceCollapsibleTrigger>
            {isStreaming && (
              <div className="ml-[7px] mt-1 h-[2px] w-44 max-w-full overflow-hidden rounded-full bg-primary/12">
                <div className="h-full w-1/3 rounded-full bg-primary/80 toast-indeterminate" />
              </div>
            )}
            <TraceCollapsibleContent className="space-y-1.5">
              {part.phases.length > 0 && (
                <Trace>
                  {part.phases.map((step, idx) => {
                    const isLast = idx === part.phases.length - 1
                    const stepRunning = isStreaming && isLast
                    return (
                      <TraceLine key={`${step.phase}-${idx}`} status={stepRunning ? 'running' : 'complete'}>
                        <TraceIcon>
                          {stepRunning ? (
                            <LoaderCircle size={11} className="animate-spin text-primary" />
                          ) : (
                            <CheckCircle2 size={11} className="text-emerald-500" />
                          )}
                        </TraceIcon>
                        <TraceTitle running={stepRunning} className="text-[11px] font-normal">
                          {getPhaseLabel(step.phase)}
                        </TraceTitle>
                        {step.detail && <TraceDescription className="truncate">{step.detail}</TraceDescription>}
                      </TraceLine>
                    )
                  })}
                </Trace>
              )}
              {hasText && (
                <div
                  ref={thoughtBoxRef}
                  className={`max-h-52 overflow-y-auto whitespace-pre-wrap rounded-xl border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground transition-colors ${
                    isStreaming
                      ? 'border-primary/20 bg-primary/[0.04] shadow-xs'
                      : 'border-border/55 bg-secondary/25'
                  }`}
                >
                  {part.text}
                  {isStreaming && <span className="streaming-cursor" aria-hidden="true" />}
                </div>
              )}
              {part.usage && (part.usage.input_tokens > 0 || part.usage.output_tokens > 0) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono text-[9.5px] text-muted-foreground/80">
                  <span>in: {part.usage.input_tokens}</span>
                  <span>out: {part.usage.output_tokens}</span>
                  {part.usage.ms_to_first_token > 0 && <span>TTFT: {part.usage.ms_to_first_token}ms</span>}
                </div>
              )}
            </TraceCollapsibleContent>
          </TraceCollapsible>
        )}
      </Trace>
    </div>
  )
})
