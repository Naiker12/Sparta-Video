import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Clock,
  Cpu,
  Film,
  Flag,
  Maximize2,
  Scissors,
  SlidersHorizontal,
  Subtitles,
  Type,
  Volume2,
  XCircle,
  Zap,
} from 'lucide-react'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Spinner } from '../../../shared/ui/spinner'
import { toast } from '../../../shared/ui/toast-service'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '../../../shared/ui/trace'
import {
  Checkpoint,
  Plan,
  PlanAction,
  PlanContent,
  PlanFooter,
  PlanHeader,
  PlanTitle,
  Task,
  TaskItem,
  Tool,
} from '../../../shared/ui/ai-elements'
import { t } from '../../../shared/i18n/locale'
import { formatOperationLabel, type AIOperation, type AIProposal, type AIVideoGuide } from '../services/ai-operations'
import type { ChatPhase } from '../services/ai-chat'
import { runGuideProductionPipeline, type SubagentStageState } from '../services/production-pipeline'

const PHASE_ORDER: ChatPhase[] = ['readingContext', 'waitingProvider', 'generating', 'validating']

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

export function AssistantThinkingCard({
  phase = 'waitingProvider',
  phaseDetail,
  reasoning,
  streamingText,
  onStop,
}: {
  mode: 'create' | 'edit'
  phase?: ChatPhase
  phaseDetail?: string
  reasoning?: string
  streamingText?: string
  onStop?: () => void
}) {
  const [elapsedSec, setElapsedSec] = useState(0)
  const [open, setOpen] = useState<boolean>(true)
  const activeIndex = Math.max(0, PHASE_ORDER.indexOf(phase))

  useEffect(() => {
    const start = Date.now()
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - start) / 1000)
    }, 250)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div role="status" aria-live="polite" className="ml-8 py-1.5 flex flex-col gap-1.5">
      <Trace>
        <TraceCollapsible open={open} onOpenChange={setOpen}>
          <TraceCollapsibleTrigger>
            <TraceLine status="running">
              <TraceIcon>
                <Spinner className="size-3.5 text-muted-foreground" />
              </TraceIcon>
              <TraceTitle running>
                {getPhaseLabel(phase)}
              </TraceTitle>
              <TraceDescription>
                {phaseDetail ? `${phaseDetail} · ` : ''}{elapsedSec.toFixed(1)}s
              </TraceDescription>
              {onStop && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    onStop()
                  }}
                  className="ml-auto px-2 py-0.5 rounded bg-secondary hover:bg-destructive/20 hover:text-destructive text-[10px] font-medium text-muted-foreground border border-border cursor-pointer transition-colors"
                >
                  {t('Detener', 'Stop')}
                </button>
              )}
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <div className="flex flex-col gap-1">
              {PHASE_ORDER.slice(0, activeIndex + 1).map((stepPhase, idx) => {
                const isActive = idx === activeIndex
                return (
                  <TraceLine key={stepPhase} status={isActive ? 'running' : 'complete'}>
                    <TraceIcon>
                      {isActive ? (
                        <Spinner className="size-3 text-muted-foreground" />
                      ) : (
                        <CheckCircle2 size={11} className="text-muted-foreground/75" />
                      )}
                    </TraceIcon>
                    <span className={isActive ? 'shimmer text-[11px] font-medium' : 'text-[11px] text-muted-foreground'}>
                      {getPhaseLabel(stepPhase)}
                      {isActive && phaseDetail ? ` (${phaseDetail})` : ''}
                    </span>
                  </TraceLine>
                )
              })}
              {reasoning && reasoning.trim().length > 0 && (
                <div className="mt-1 px-2 py-1.5 rounded bg-muted/40 border border-border/60 text-[11px] text-muted-foreground whitespace-pre-wrap max-h-28 overflow-y-auto">
                  {reasoning}
                </div>
              )}
            </div>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
      {streamingText && streamingText.trim().length > 0 && (
        <div className="px-3 py-2 rounded-lg bg-card border border-border text-xs text-foreground whitespace-pre-wrap leading-relaxed">
          {streamingText}
        </div>
      )}
    </div>
  )
}

export function VideoGuideCard({
  guide,
  onSendToVideoStudio,
}: {
  guide: AIVideoGuide
  onSendToVideoStudio?: (guide: AIVideoGuide) => void
}) {
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({})
  const [pipelineStages, setPipelineStages] = useState<SubagentStageState[] | null>(null)
  const [producing, setProducing] = useState(false)

  const checklist = guide.checklist ?? []
  const scenes = guide.scenes ?? []
  const completedCount = checklist.filter((_, idx) => checkedSteps[idx]).length

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
  }

  const handleAutoProduce = async () => {
    if (producing) return
    setProducing(true)
    const toastId = toast.loading(t('Ejecutando subagentes de producción…', 'Running production sub-agents…'))
    try {
      const result = await runGuideProductionPipeline(guide, (stages) => {
        setPipelineStages(stages)
      })
      toast.success(
        t('Producción montada en la línea de tiempo', 'Production mounted on the timeline'),
        {
          id: toastId,
          description: `${result.imagesCreated} img · ${result.audioCreated ? 'voz IA' : 'sin voz'} · ${result.clipsMounted} clips`,
        },
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Error al ejecutar subagentes', 'Sub-agent pipeline error'), {
        id: toastId,
      })
    } finally {
      setProducing(false)
    }
  }

  return (
    <Plan className="mt-2 gap-2">
      <PlanHeader className="px-2.5 pb-0 pt-2.5">
        <div className="flex min-w-0 items-start gap-2">
          <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-amber-500/30 bg-amber-500/12 text-amber-500">
            <Clapperboard size={13} />
          </span>
          <div className="min-w-0">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-amber-500">
              {t('Guía previa al video', 'Pre-video guide')}
            </span>
            <PlanTitle className="mt-0.5 text-[11.5px]">{guide.objective}</PlanTitle>
          </div>
        </div>
        {guide.estimatedDuration && (
          <PlanAction>
            <Badge variant="outline" className="gap-1 border-amber-500/35 bg-amber-500/10 px-1.5 py-0 text-[9px] text-foreground">
              <Clock size={9} className="text-amber-500" />
              {guide.estimatedDuration}
            </Badge>
          </PlanAction>
        )}
      </PlanHeader>

      <PlanContent className="space-y-2 px-2.5 pb-2.5 pt-0">
        {guide.format && (
          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <Film size={11} className="shrink-0 text-amber-500" />
            <span>{guide.format}</span>
          </div>
        )}

        {guide.hook && (
          <div className="rounded-lg border border-primary/25 bg-primary/[0.06] px-2 py-1.5">
            <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-primary">
              <Zap size={10} />
              {t('Gancho (0–3 s)', 'Hook (0–3 s)')}
            </span>
            <p className="mb-0 mt-0.5 text-[10.5px] leading-snug text-foreground">{guide.hook}</p>
          </div>
        )}

        {scenes.length > 0 && (
          <Task
            title={t('Escaleta de escenas', 'Scene breakdown')}
            badge={<Badge variant="secondary" className="px-1.5 py-0 text-[9px]">{scenes.length}</Badge>}
            defaultOpen={scenes.length <= 3}
          >
            <ol className="m-0 list-none divide-y divide-border/60 p-0">
              {scenes.map((scene, idx) => (
                <li key={idx} className="space-y-0.5 py-1.5 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-primary/12 px-1 py-0.5 font-mono text-[9px] font-semibold text-primary">
                      {scene.timeRange}
                    </span>
                    <strong className="truncate text-[10.5px] font-semibold text-foreground">{scene.title}</strong>
                  </div>
                  <p className="m-0 text-[10px] leading-snug text-muted-foreground">{scene.visual}</p>
                  {scene.audioOrText && (
                    <p className="m-0 text-[10px] italic leading-snug text-foreground/85">
                      “{scene.audioOrText}”
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </Task>
        )}

        {checklist.length > 0 && (
          <Task
            title={t('Tareas en Sparta Video', 'Sparta Video tasks')}
            badge={<span className="font-mono text-[9px] text-muted-foreground">{completedCount}/{checklist.length}</span>}
            defaultOpen={false}
          >
            <div className="space-y-0.5">
              {checklist.map((step, idx) => (
                <TaskItem key={idx} completed={Boolean(checkedSteps[idx])} onClick={() => toggleStep(idx)}>
                  {step}
                </TaskItem>
              ))}
            </div>
          </Task>
        )}
        {pipelineStages && (
          <div className="rounded-lg border border-border/80 bg-secondary/30 p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Cpu size={10} className="text-primary" />
                {t('Pipeline de subagentes', 'Sub-agent pipeline')}
              </span>
              {producing && <span className="shimmer">{t('En curso…', 'Running…')}</span>}
            </div>
            <ul className="m-0 list-none space-y-1 p-0">
              {pipelineStages.map((stage) => (
                <li key={stage.id} className="flex items-start gap-1.5 text-[10px] leading-snug">
                  <span className="mt-0.5 shrink-0">
                    {stage.status === 'running' ? (
                      <Spinner className="size-3 text-primary" />
                    ) : stage.status === 'done' ? (
                      <CheckCircle2 size={11} className="text-emerald-500" />
                    ) : stage.status === 'error' ? (
                      <XCircle size={11} className="text-rose-500" />
                    ) : (
                      <span className="inline-block size-2 rounded-full bg-muted-foreground/40 ml-0.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className={`font-medium ${stage.status === 'running' ? 'shimmer text-foreground' : 'text-foreground'}`}>
                      {stage.title}
                    </span>
                    {stage.detail && (
                      <span className="block text-[9.5px] text-muted-foreground truncate">{stage.detail}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PlanContent>

      <PlanFooter className="flex flex-col gap-1.5 px-2.5 pb-2.5 pt-0">
        <Button
          type="button"
          variant="primary"
          size="xs"
          disabled={producing}
          onClick={() => void handleAutoProduce()}
          className="h-7 w-full justify-between px-2.5 text-[10.5px]"
        >
          <span className="inline-flex items-center gap-1.5">
            {producing ? <Spinner className="size-3 text-primary-foreground" /> : <Cpu size={12} />}
            <span className={producing ? 'shimmer' : undefined}>
              {producing
                ? t('Produciendo escenas y voz…', 'Producing scenes & voice…')
                : t('Producir con subagentes (Imágenes + Voz + Montaje)', 'Produce with sub-agents (Images + Voice + Edit)')}
            </span>
          </span>
          <ChevronRight size={12} />
        </Button>

        {onSendToVideoStudio && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={producing}
            onClick={() => onSendToVideoStudio(guide)}
            className="h-7 w-full justify-between border-amber-500/35 bg-amber-500/10 px-2.5 text-[10.5px] text-foreground hover:bg-amber-500/20"
          >
            <span className="inline-flex items-center gap-1.5">
              <Film size={12} className="text-amber-500" />
              {t('Enviar escenas a Video IA (Veo / Fal / Runway)', 'Send scenes to AI Video (Veo / Fal / Runway)')}
            </span>
            <ChevronRight size={12} />
          </Button>
        )}
      </PlanFooter>
    </Plan>
  )
}

function getOperationIcon(op: AIOperation) {
  switch (op.type) {
    case 'generate_subtitles':
      return <Subtitles size={12} className="shrink-0 text-sky-500" />
    case 'add_text_clip':
      return <Type size={12} className="shrink-0 text-violet-500" />
    case 'add_marker':
      return <Flag size={12} className="shrink-0 text-amber-500" />
    case 'set_clip_volume':
    case 'set_clip_fades':
      return <Volume2 size={12} className="shrink-0 text-emerald-500" />
    case 'split_clip':
    case 'delete_clip':
    case 'pack_clips':
      return <Scissors size={12} className="shrink-0 text-rose-500" />
    case 'set_sequence':
    case 'set_clip_transform':
      return <Maximize2 size={12} className="shrink-0 text-cyan-500" />
    default:
      return <SlidersHorizontal size={12} className="shrink-0 text-primary" />
  }
}

export function ProposalActionCard({
  proposal,
  onApply,
}: {
  proposal: AIProposal
  onApply: (proposal: AIProposal) => { applied: number; failed: number }
}) {
  const [appliedCount, setAppliedCount] = useState<number | null>(null)

  const handleApply = () => {
    const result = onApply(proposal)
    if (result.applied > 0) {
      setAppliedCount(result.applied)
    }
  }

  return (
    <Tool
      title={proposal.title}
      subtitle={proposal.guide ? t('Montaje inicial en línea de tiempo', 'Initial timeline setup') : t('Propuesta de edición', 'Editing proposal')}
      state={appliedCount !== null ? 'completed' : 'pending'}
      badge={`${proposal.operations.length} ${proposal.operations.length === 1 ? t('acción', 'action') : t('acciones', 'actions')}`}
      defaultOpen
    >
      {proposal.summary && <p className="mb-2 mt-0 text-[11px] leading-relaxed text-muted-foreground">{proposal.summary}</p>}

      {proposal.operations.length > 0 && (
        <ul className="m-0 list-none space-y-1.5 rounded-lg border border-border/70 bg-secondary/35 px-2.5 py-2">
          {proposal.operations.map((op, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[10.5px] leading-snug text-foreground">
              <span className="mt-0.5">{getOperationIcon(op)}</span>
              <span className="min-w-0 break-words">{formatOperationLabel(op)}</span>
            </li>
          ))}
        </ul>
      )}

      <Checkpoint
        applied={appliedCount !== null}
        label={
          appliedCount !== null
            ? t(`Aplicado (${appliedCount} cambios) · Ctrl+Z deshace`, `Applied (${appliedCount} changes) · Ctrl+Z to undo`)
            : t('Listo para aplicar en la secuencia', 'Ready to apply to sequence')
        }
        actionLabel={appliedCount !== null ? t('Reaplicar', 'Re-apply') : t('Aplicar propuesta', 'Apply proposal')}
        onTrigger={handleApply}
      />
    </Tool>
  )
}
