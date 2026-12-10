import * as React from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { cn } from '../lib/utils'
import { t } from '../i18n/locale'

export interface SearchableOption {
  value: string
  label: string
  sublabel?: string
  badge?: string
  icon?: React.ReactNode
  keywords?: string
}

export interface SearchableSelectProps {
  value: string
  onValueChange: (value: string) => void
  options: SearchableOption[]
  placeholder?: string
  searchPlaceholder?: string
  ariaLabel?: string
  className?: string
  triggerClassName?: string
  popupClassName?: string
  side?: 'top' | 'bottom'
  disabled?: boolean
}

export function SearchableSelect({
  value,
  onValueChange,
  options,
  placeholder,
  searchPlaceholder,
  ariaLabel,
  className,
  triggerClassName,
  popupClassName,
  side = 'bottom',
  disabled = false,
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  const selected = React.useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  )

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.sublabel ?? ''} ${opt.badge ?? ''} ${opt.keywords ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [options, query])

  React.useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 10)
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const showSearch = options.length > 5

  return (
    <div ref={containerRef} className={cn('relative min-w-0', className)}>
      <button
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (disabled) return
          setOpen((prev) => !prev)
          if (open) setQuery('')
        }}
        className={cn(
          'flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-border bg-input px-2.5 text-left text-xs text-foreground shadow-xs transition-colors hover:border-border/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
          {selected?.icon && <span className="shrink-0">{selected.icon}</span>}
          <span className={cn('truncate', !selected && 'text-muted-foreground')}>
            {selected?.label ?? placeholder ?? t('Seleccionar…', 'Select…')}
          </span>
        </span>
        <ChevronDown size={13} className={cn('shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={cn(
            "absolute left-0 z-50 w-full overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg",
            side === 'top' ? 'bottom-full mb-1 min-w-40' : 'top-full mt-1',
            popupClassName,
          )}
        >
          {showSearch && (
            <div className="flex items-center gap-1.5 border-b border-border/70 px-2.5 py-1.5">
              <Search size={12} className="shrink-0 text-muted-foreground" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder ?? t('Buscar modelo o ID…', 'Search model or ID…')}
                aria-label={searchPlaceholder ?? t('Buscar modelo', 'Search model')}
                className="w-full bg-transparent text-[11px] text-foreground placeholder:text-muted-foreground outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={t('Limpiar búsqueda', 'Clear search')}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          )}

          <div className="max-h-60 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-[11px] text-muted-foreground">
                {t('No se encontraron modelos.', 'No models found.')}
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onValueChange(opt.value)
                      setOpen(false)
                      setQuery('')
                    }}
                    className={cn(
                      'flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors cursor-pointer',
                      isSelected ? 'bg-primary/12 text-foreground' : 'hover:bg-secondary/70 text-foreground',
                    )}
                  >
                    <span className="flex min-w-0 flex-1 items-start gap-1.5">
                      {opt.icon && <span className="mt-0.5 shrink-0">{opt.icon}</span>}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="break-words text-xs font-medium leading-snug">{opt.label}</span>
                          {opt.badge && (
                            <span className="rounded border border-border/80 bg-secondary/70 px-1 py-0 text-[8.5px] font-medium text-muted-foreground">
                              {opt.badge}
                            </span>
                          )}
                        </span>
                        {opt.sublabel && (
                          <span className="block truncate font-mono text-[9.5px] text-muted-foreground">
                            {opt.sublabel}
                          </span>
                        )}
                      </span>
                    </span>
                    {isSelected && <Check size={12} className="mt-0.5 shrink-0 text-primary" />}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
