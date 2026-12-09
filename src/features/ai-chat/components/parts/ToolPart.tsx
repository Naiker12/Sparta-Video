import { memo } from 'react'
import { Tool, type ToolState } from '../../../../shared/ui/ai-elements'
import { t } from '../../../../shared/i18n/locale'
import type { ToolPartData } from '../../types'

export interface ToolPartProps {
  part: ToolPartData
  /** When a completed tool call is rendered as a specialized ProposalActionCard, skip duplicate generic Tool card. */
  handledExternally?: boolean
}

function formatToolTitle(name: string): string {
  switch (name) {
    case 'propose_timeline_edits':
      return t('Propuesta de edición en timeline', 'Timeline edit proposal')
    default:
      return name || t('Herramienta IA', 'AI tool')
  }
}

export const ToolPart = memo(function ToolPart({ part, handledExternally = false }: ToolPartProps) {
  if (handledExternally && part.status === 'completed') {
    return null
  }

  const state: ToolState =
    part.status === 'running' ? 'running' : part.status === 'error' ? 'error' : 'completed'

  const badge =
    part.status === 'running'
      ? part.progress !== undefined
        ? `${Math.round(part.progress)}%`
        : t('En curso', 'Running')
      : part.status === 'error'
        ? t('Error', 'Error')
        : t('Listo', 'Done')

  const hasArgs = part.arguments !== undefined && part.arguments !== null

  return (
    <Tool
      title={formatToolTitle(part.name)}
      subtitle={part.name}
      state={state}
      badge={badge}
      defaultOpen={part.status === 'running'}
    >
      {part.status === 'running' && (
        <div className="space-y-1.5">
          <p className="m-0 text-[10.5px] text-muted-foreground">
            {t('Preparando parámetros estructurados…', 'Preparing structured parameters…')}
          </p>
          {part.progress !== undefined && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${Math.min(100, Math.max(0, part.progress))}%` }}
              />
            </div>
          )}
        </div>
      )}
      {part.status !== 'running' && hasArgs && (
        <pre className="m-0 max-h-40 overflow-auto rounded bg-secondary/40 p-2 font-mono text-[10px] text-muted-foreground">
          {JSON.stringify(part.arguments, null, 2)}
        </pre>
      )}
    </Tool>
  )
})
