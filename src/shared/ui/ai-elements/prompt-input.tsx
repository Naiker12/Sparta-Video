import * as React from 'react'
import { ArrowUp } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from '../button'

export const PromptInput = React.forwardRef<HTMLFormElement, React.FormHTMLAttributes<HTMLFormElement>>(
  ({ className, ...props }, ref) => (
    <form
      ref={ref}
      data-slot="ai-prompt-input"
      className={cn(
        'relative mx-2.5 mb-2 flex flex-col gap-1.5 rounded-2xl border border-border/80 bg-card/95 px-3.5 pb-2.5 pt-3 shadow-sm transition-all focus-within:border-foreground/20 focus-within:ring-1 focus-within:ring-foreground/10',
        className,
      )}
      {...props}
    />
  ),
)
PromptInput.displayName = 'PromptInput'

export const PromptInputHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} data-slot="ai-prompt-header" className={cn('flex items-center gap-1.5', className)} {...props} />
  ),
)
PromptInputHeader.displayName = 'PromptInputHeader'

export const PromptInputTextarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    data-slot="ai-prompt-textarea"
    rows={2}
    className={cn(
      'min-h-[42px] max-h-[160px] w-full resize-none border-0 bg-transparent px-0.5 py-0.5 text-[13px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 focus:outline-none',
      className,
    )}
    {...props}
  />
))
PromptInputTextarea.displayName = 'PromptInputTextarea'

export const PromptInputFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-prompt-footer"
      className={cn('flex items-center justify-between gap-2 pt-1', className)}
      {...props}
    />
  ),
)
PromptInputFooter.displayName = 'PromptInputFooter'

export const PromptInputTools = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} data-slot="ai-prompt-tools" className={cn('flex min-w-0 items-center gap-1', className)} {...props} />
  ),
)
PromptInputTools.displayName = 'PromptInputTools'

export interface PromptInputSubmitProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  status?: 'ready' | 'submitted' | 'streaming'
  onStop?: () => void
}

export const PromptInputSubmit = React.forwardRef<HTMLButtonElement, PromptInputSubmitProps>(
  ({ status = 'ready', onStop, className, children, disabled, onClick, ...props }, ref) => {
    const busy = status === 'submitted' || status === 'streaming'
    if (busy && onStop) {
      return (
        <button
          ref={ref}
          type="button"
          onClick={onStop}
          aria-label="Detener generación"
          title="Detener generación"
          className={cn(
            'inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-secondary/90 transition-colors hover:bg-secondary cursor-pointer',
            className,
          )}
          {...props}
        >
          <span className="size-3 rounded-[2.5px] bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.35)]" />
        </button>
      )
    }
    return (
      <Button
        ref={ref}
        type="submit"
        variant="primary"
        size="icon"
        disabled={disabled || busy}
        onClick={onClick}
        className={cn('size-8 shrink-0 rounded-full', className)}
        {...props}
      >
        {children ?? <ArrowUp size={15} strokeWidth={2.2} />}
      </Button>
    )
  },
)
PromptInputSubmit.displayName = 'PromptInputSubmit'
