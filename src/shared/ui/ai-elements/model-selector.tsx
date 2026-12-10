import type { ReactNode } from 'react'
import { Cpu } from 'lucide-react'
import { cn } from '../../lib/utils'
import { SearchableSelect } from '../searchable-select'

export interface ModelSelectorOption {
  value: string
  label: string
  sublabel?: string
  badge?: string
  icon?: ReactNode
  group?: string
}

export interface ModelSelectorProps {
  value: string
  onValueChange: (value: string) => void
  options: ModelSelectorOption[]
  placeholder: string
  ariaLabel: string
  className?: string
  showIcon?: boolean
  variant?: 'default' | 'ghost'
}

export function ModelSelector({
  value,
  onValueChange,
  options,
  placeholder,
  ariaLabel,
  className,
  showIcon = true,
  variant = 'default',
}: ModelSelectorProps) {
  const mappedOptions = options.map((opt) => ({
    value: opt.value,
    label: opt.label,
    sublabel: opt.sublabel,
    badge: opt.badge,
    icon: opt.icon ?? (showIcon ? <Cpu size={12} className="text-muted-foreground" /> : undefined),
  }))

  return (
    <SearchableSelect
      value={value}
      onValueChange={onValueChange}
      options={mappedOptions}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
      className={className}
      side="top"
      popupClassName={showIcon ? 'w-[min(280px,65vw)]' : undefined}
      triggerClassName={cn(
        variant === 'ghost'
          ? 'h-7 rounded-lg border-transparent bg-transparent px-1.5 text-[11.5px] font-medium text-foreground/90 shadow-none hover:bg-secondary/60'
          : 'h-7 rounded-lg border-border/80 bg-secondary/45 px-2 text-[11px] font-medium text-foreground shadow-none hover:bg-secondary/75',
      )}
    />
  )
}
