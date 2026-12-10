import { memo, useState } from 'react'
import { Check, CheckCircle2, ShieldAlert, X, XCircle } from 'lucide-react'
import { Button } from '../../../../shared/ui/button'
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '../../../../shared/ui/trace'
import { t } from '../../../../shared/i18n/locale'
import type { ConfirmationPartData } from '../../types'

export interface ConfirmationPartProps {
  part: ConfirmationPartData
  onApprove?: (callId: string) => void
  onReject?: (callId: string) => void
}

/**
 * Follows shadcn/ui AI Elements `Confirmation` pattern:
 * - While pending: breaks out of `Trace` as a bordered human-in-the-loop Item.
 * - Once answered: collapses back into a single borderless `TraceLine`.
 */
export const ConfirmationPart = memo(function ConfirmationPart({
  part,
  onApprove,
  onReject,
}: ConfirmationPartProps) {
  const [localDecision, setLocalDecision] = useState<'approved' | 'rejected' | undefined>(part.decision)
  const decision = part.decision ?? localDecision

  const handleApprove = () => {
    setLocalDecision('approved')
    onApprove?.(part.callId)
  }

  const handleReject = () => {
    setLocalDecision('rejected')
    onReject?.(part.callId)
  }

  if (decision === 'approved' || decision === 'rejected') {
    const approved = decision === 'approved'
    return (
      <div className="my-1.5 min-w-0">
        <Trace>
          <TraceLine status={approved ? 'complete' : 'error'}>
            <TraceIcon>
              {approved ? (
                <CheckCircle2 size={12} className="text-emerald-500" />
              ) : (
                <XCircle size={12} className="text-destructive" />
              )}
            </TraceIcon>
            <TraceTitle>
              {approved ? t('Aprobado', 'Approved') : t('Rechazado', 'Rejected')}
            </TraceTitle>
            <TraceDescription className="truncate">{part.summary}</TraceDescription>
          </TraceLine>
        </Trace>
      </div>
    )
  }

  return (
    <div
      role="region"
      aria-label={t('Requiere tu aprobación', 'Approval required')}
      className="mt-2 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-500/35 bg-card/95 px-3 py-2.5 shadow-xs"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-amber-500/12 text-amber-500">
          <ShieldAlert size={13} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold text-foreground">
            {t('Requiere tu aprobación', 'Approval required')}
          </div>
          <p className="m-0 mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
            {part.summary}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button type="button" variant="outline" size="xs" onClick={handleReject} className="h-6 gap-1 text-[10px]">
          <X size={10} />
          {t('Rechazar', 'Reject')}
        </Button>
        <Button type="button" variant="primary" size="xs" onClick={handleApprove} className="h-6 gap-1 text-[10px]">
          <Check size={10} />
          {t('Aprobar', 'Approve')}
        </Button>
      </div>
    </div>
  )
})
