import type { ReactNode } from 'react'
import { Tooltip } from '../../../shared/ui/tooltip'

export function IconButton({ label, children, active = false, disabled = false, onClick }: { label: string; children: ReactNode; active?: boolean; disabled?: boolean; onClick?: () => void }) {
  return (
    <Tooltip content={label}>
      <button type="button" className={`icon-button ${active ? 'active' : ''}`} aria-label={label} disabled={disabled} onClick={onClick}>
        {children}
      </button>
    </Tooltip>
  )
}

export function Property({ label, x, y, suffix = '' }: { label: string; x: string; y?: string; suffix?: string }) {
  return <div className="property-row"><span>{label}</span><div className="property-values"><span>{x}<i>{suffix}</i></span>{y && <span>{y}</span>}</div></div>
}
