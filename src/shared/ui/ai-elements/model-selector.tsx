import type { ReactNode } from 'react'
import { Cpu } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../select'

export interface ModelSelectorOption {
  value: string
  label: string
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
}

export function ModelSelector({
  value,
  onValueChange,
  options,
  placeholder,
  ariaLabel,
  className,
  showIcon = true,
}: ModelSelectorProps) {
  const selectedOption = options.find((opt) => opt.value === value)
  return (
    <Select value={value || undefined} onValueChange={onValueChange}>
      <SelectTrigger
        aria-label={ariaLabel}
        className={cn(
          'h-7 min-w-0 rounded-lg border-border/80 bg-secondary/45 px-2 text-[11px] font-medium text-foreground shadow-none hover:bg-secondary/75',
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          {showIcon && !selectedOption?.icon && <Cpu size={11} className="shrink-0 text-primary" />}
          <span className="truncate">
            <SelectValue placeholder={placeholder} />
          </span>
        </span>
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              {opt.icon}
              <span>{opt.label}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
