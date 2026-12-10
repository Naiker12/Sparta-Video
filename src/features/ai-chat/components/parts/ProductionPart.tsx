import { Subagent, type SubagentStatus } from '../../../../shared/ui/ai-elements'
import { t } from '../../../../shared/i18n/locale'
import type { ProductionStage } from '../../events'
import type { ProductionPartData } from '../../types'

function stageLabel(id: ProductionStage['id']) {
  switch (id) {
    case 'script': return t('Guion', 'Script')
    case 'images': return t('Imágenes', 'Images')
    case 'voice': return t('Locución', 'Narration')
    case 'music': return t('Música', 'Music')
    case 'timeline': return t('Montaje', 'Timeline')
  }
}

function stageState(status: ProductionStage['status']): { label: string; icon: SubagentStatus } {
  switch (status) {
    case 'pending': return { label: t('En espera', 'Waiting'), icon: 'pending' }
    case 'running': return { label: t('En curso', 'Running'), icon: 'running' }
    case 'complete': return { label: t('Listo', 'Done'), icon: 'complete' }
    case 'partial': return { label: t('Parcial', 'Partial'), icon: 'warning' }
    case 'error': return { label: t('Falló', 'Failed'), icon: 'error' }
    case 'skipped': return { label: t('Omitido', 'Skipped'), icon: 'pending' }
    case 'cancelled': return { label: t('Cancelado', 'Cancelled'), icon: 'pending' }
  }
}

export function ProductionPart({ part }: { part: ProductionPartData }) {
  const running = part.stages.find((stage) => stage.status === 'running')
  const cancelled = part.stages.some((stage) => stage.status === 'cancelled')
  const failed = part.stages.some((stage) => stage.status === 'error' || stage.status === 'partial')
  const produced = part.stages.some((stage) => stage.id !== 'script' && (stage.status === 'complete' || stage.status === 'partial'))
  const status = !part.finished ? 'running' : cancelled ? 'pending' : failed ? produced ? 'warning' : 'error' : 'complete'
  const summary = !part.finished
    ? running ? stageLabel(running.id) : t('Iniciando', 'Starting')
    : cancelled ? t('Cancelada', 'Cancelled')
      : failed ? produced ? t('Producción parcial', 'Partial production') : t('Con errores', 'Failed')
        : produced ? t('Completada', 'Completed') : t('Sin recursos generados', 'No assets generated')

  return (
    <Subagent
      className="mb-3"
      name={t('Orquestador de producción', 'Production orchestrator')}
      summary={summary}
      status={status}
      steps={part.stages.map((stage) => {
        const state = stageState(stage.status)
        return {
          id: stage.id,
          label: stageLabel(stage.id),
          model: stage.model,
          status: state.icon,
          detail: [
            state.label,
            stage.detail,
            stage.elapsedMs === undefined ? undefined : `${(stage.elapsedMs / 1000).toFixed(1)} s`,
          ].filter(Boolean).join(' · '),
        }
      })}
    />
  )
}
