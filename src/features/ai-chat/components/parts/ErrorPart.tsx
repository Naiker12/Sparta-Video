import { memo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react'
import { Button } from '../../../../shared/ui/button'
import { t } from '../../../../shared/i18n/locale'
import type { ErrorPartData } from '../../types'

export interface ErrorPartProps {
  part: ErrorPartData
  onRetry?: () => void
}

export const ErrorPart = memo(function ErrorPart({ part, onRetry }: ErrorPartProps) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div
      role="alert"
      className="mt-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2.5 text-[11px] text-foreground"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle size={14} className="mt-0.5 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-destructive">
            {t('No se pudo completar la operación', 'Operation could not be completed')}
          </div>
          <p className="mb-0 mt-0.5 leading-snug text-foreground/90">{part.message}</p>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
        >
          {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          {t('Detalles técnicos', 'Technical details')}
        </button>

        {onRetry && (
          <Button type="button" variant="outline" size="xs" onClick={onRetry} className="h-6 gap-1 text-[10px]">
            <RotateCcw size={10} />
            {t('Reintentar', 'Retry')}
          </Button>
        )}
      </div>

      {expanded && (
        <pre className="mt-1.5 max-h-28 overflow-auto rounded bg-background/60 p-1.5 font-mono text-[9.5px] text-muted-foreground">
          {`code: ${part.code}${part.detail ? `\n${part.detail}` : ''}`}
        </pre>
      )}
    </div>
  )
})
