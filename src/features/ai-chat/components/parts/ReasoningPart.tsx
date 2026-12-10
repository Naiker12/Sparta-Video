import { memo, useEffect, useState } from 'react'
import { CheckCircle2, LoaderCircle } from 'lucide-react'
import { Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '../../../../shared/ui/trace'
import { t } from '../../../../shared/i18n/locale'
import type { ChatPhase } from '../../events'
import type { ReasoningPartData } from '../../types'

function phaseLabel(phase?: ChatPhase): string {
  switch (phase) {
    case 'readingContext': return t('Leyendo contexto del proyecto', 'Reading project context')
    case 'waitingProvider': return t('Esperando respuesta del modelo', 'Waiting for model response')
    case 'generating': return t('Generando respuesta', 'Generating response')
    case 'validating': return t('Validando propuesta', 'Validating proposal')
    default: return t('Iniciando solicitud…', 'Starting request…')
  }
}

export interface ReasoningPartProps {
  part: ReasoningPartData
  activeModelLabel?: string
}

export const ReasoningPart = memo(function ReasoningPart({ part, activeModelLabel }: ReasoningPartProps) {
  const running = Boolean(part.isStreaming)
  const [open, setOpen] = useState<boolean>()
  const [liveElapsed, setLiveElapsed] = useState(0)
  const hasText = Boolean(part.text.trim())

  useEffect(() => {
    if (!running) return
    const startedAt = performance.now()
    const timer = window.setInterval(() => setLiveElapsed((performance.now() - startedAt) / 1000), 200)
    return () => window.clearInterval(timer)
  }, [running])

  if (!running && !hasText && part.phases.length === 0) return null

  const model = part.phases.find((step) => step.phase === 'waitingProvider')?.detail ?? activeModelLabel
  const elapsed = running ? liveElapsed : part.elapsedSeconds
  const title = running
    ? hasText ? t('Pensando…', 'Thinking…') : phaseLabel(part.phases.at(-1)?.phase)
    : hasText ? t('Pensamiento', 'Thought') : t('Actividad del modelo', 'Model activity')

  const line = (
    <TraceLine status={running ? 'running' : undefined}>
      <TraceIcon>
        {running ? <LoaderCircle size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
      </TraceIcon>
      <TraceTitle running={running}>{title}</TraceTitle>
      {model && <TraceDescription className="truncate" title={model}>{model}</TraceDescription>}
      {elapsed !== undefined && <TraceDescription>{elapsed.toFixed(1)} s</TraceDescription>}
    </TraceLine>
  )

  return (
    <Trace className="mb-2 min-w-0">
      {hasText ? (
        <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
          <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
          <TraceCollapsibleContent className="whitespace-pre-wrap break-words">
            {part.text}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      ) : line}
    </Trace>
  )
})
