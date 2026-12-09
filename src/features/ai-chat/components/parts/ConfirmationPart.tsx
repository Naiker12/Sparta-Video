import { memo, useState } from 'react'
import { Check, ShieldAlert, X } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent } from '../../../../shared/ui/card'
import { t } from '../../../../shared/i18n/locale'
import type { ConfirmationPartData } from '../../types'

export interface ConfirmationPartProps {
  part: ConfirmationPartData
  onApprove?: (callId: string) => void
  onReject?: (callId: string) => void
}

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

  return (
    <Card className="mt-2 border-amber-500/40 bg-amber-500/10 shadow-xs">
      <CardContent className="space-y-2 py-2.5">
        <div className="flex items-start gap-2">
          <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-500" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-semibold text-foreground">
              {t('Requiere tu aprobación', 'Approval required')}
            </div>
            <p className="m-0 mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
              {part.summary}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5">
          {decision === 'approved' ? (
            <Badge variant="outline" className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-[9.5px] text-emerald-500">
              <Check size={10} />
              {t('Aprobado', 'Approved')}
            </Badge>
          ) : decision === 'rejected' ? (
            <Badge variant="outline" className="gap-1 border-destructive/40 bg-destructive/10 text-[9.5px] text-destructive">
              <X size={10} />
              {t('Rechazado', 'Rejected')}
            </Badge>
          ) : (
            <>
              <Button type="button" variant="ghost" size="xs" onClick={handleReject} className="h-6 gap-1 text-[10px]">
                <X size={10} />
                {t('Rechazar', 'Reject')}
              </Button>
              <Button type="button" variant="primary" size="xs" onClick={handleApprove} className="h-6 gap-1 text-[10px]">
                <Check size={10} />
                {t('Aprobar', 'Approve')}
              </Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  )
})
