import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { t } from '../i18n/locale'
import { Spinner } from './spinner'
import { useToastStore, type ToastItem, type ToastVariant } from './toast-service'

const variantConfig: Record<
  ToastVariant,
  {
    icon: typeof Info | 'spinner'
    borderAccent: string
    iconBoxClass: string
    barClass: string
  }
> = {
  success: {
    icon: CheckCircle2,
    borderAccent: 'border-emerald-500/30',
    iconBoxClass: 'bg-emerald-500/12 border-emerald-500/25 text-emerald-600 dark:text-emerald-400',
    barClass: 'bg-emerald-500',
  },
  error: {
    icon: XCircle,
    borderAccent: 'border-rose-500/35',
    iconBoxClass: 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400',
    barClass: 'bg-rose-500',
  },
  warning: {
    icon: AlertTriangle,
    borderAccent: 'border-amber-500/35',
    iconBoxClass: 'bg-amber-500/12 border-amber-500/25 text-amber-600 dark:text-amber-400',
    barClass: 'bg-amber-500',
  },
  info: {
    icon: Info,
    borderAccent: 'border-primary/25',
    iconBoxClass: 'bg-primary/12 border-primary/25 text-primary',
    barClass: 'bg-primary',
  },
  loading: {
    icon: 'spinner',
    borderAccent: 'border-primary/30',
    iconBoxClass: 'bg-primary/10 border-primary/20 text-primary',
    barClass: 'bg-primary',
  },
}

function ToastCard({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((state) => state.dismiss)
  const [paused, setPaused] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const remaining = useRef(item.duration)
  const startedAt = useRef(0)

  useEffect(() => {
    if (!item.duration || paused || leaving) return
    startedAt.current = Date.now()
    const timer = window.setTimeout(() => setLeaving(true), remaining.current)
    return () => {
      window.clearTimeout(timer)
      remaining.current -= Date.now() - startedAt.current
    }
  }, [item.duration, paused, leaving])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => dismiss(item.id), 180)
    return () => window.clearTimeout(timer)
  }, [leaving, dismiss, item.id])

  const conf = variantConfig[item.variant]
  const assertive = item.variant === 'error' || item.variant === 'warning'
  const isLoading = item.variant === 'loading'

  return (
    <li
      className={`toast toast-${item.variant} toast-enter pointer-events-auto relative flex w-[min(368px,calc(100vw-28px))] items-start gap-2.5 overflow-hidden rounded-xl border bg-popover/96 p-3 text-popover-foreground shadow-[0_10px_30px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all duration-200 select-none ${conf.borderAccent} ${
        leaving ? 'opacity-0 translate-y-2 scale-[0.97]' : 'opacity-100 translate-y-0 scale-100'
      }`}
      role={assertive ? 'alert' : 'status'}
      aria-live={assertive ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        className={`toast-icon mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border ${conf.iconBoxClass}`}
        aria-hidden="true"
      >
        {conf.icon === 'spinner' ? (
          <Spinner className="size-3.5 text-primary" />
        ) : (
          <conf.icon size={15} />
        )}
      </div>

      <div className="toast-body flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
        <p className={`toast-title m-0 text-[12px] font-semibold leading-snug tracking-tight text-foreground ${isLoading ? 'shimmer' : ''}`}>
          {item.title}
        </p>
        {item.description && (
          <p className="toast-description m-0 mt-0.5 break-words text-[11px] leading-relaxed text-muted-foreground">
            {item.description}
          </p>
        )}
      </div>

      {item.action && (
        <button
          type="button"
          className="toast-action shrink-0 self-center rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-secondary/80 cursor-pointer"
          onClick={() => {
            item.action?.onClick()
            setLeaving(true)
          }}
        >
          {item.action.label}
        </button>
      )}

      <button
        type="button"
        className="toast-close mt-0.5 shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
        aria-label={t('Cerrar notificación', 'Dismiss notification')}
        onClick={() => setLeaving(true)}
      >
        <X size={13} />
      </button>

      {isLoading ? (
        <span
          className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-primary/12"
          aria-hidden="true"
        >
          <span className="toast-indeterminate block h-full w-1/3 rounded-full bg-primary" />
        </span>
      ) : item.duration > 0 ? (
        <span
          key={item.createdAt}
          className={`toast-progress absolute bottom-0 left-0 right-0 h-[2px] origin-left opacity-70 ${conf.barClass}`}
          style={{
            animationDuration: `${item.duration}ms`,
            animationPlayState: paused || leaving ? 'paused' : 'running',
            animationName: 'toast-progress',
            animationTimingFunction: 'linear',
            animationFillMode: 'forwards',
          }}
          aria-hidden="true"
        />
      ) : null}
    </li>
  )
}

export function Toaster() {
  const toasts = useToastStore((state) => state.toasts)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        toasts.length &&
        !document.querySelector('[role="dialog"]')
      ) {
        useToastStore.getState().dismiss(toasts.at(-1)?.id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toasts])

  return (
    <section
      className="toaster pointer-events-none fixed bottom-5 right-5 z-[99999]"
      aria-label={t('Notificaciones', 'Notifications')}
    >
      <ol className="toast-list m-0 flex list-none flex-col items-end gap-2 p-0">
        {toasts.map((item) => (
          <ToastCard key={`${item.id}-${item.createdAt}`} item={item} />
        ))}
      </ol>
    </section>
  )
}
