import * as React from 'react'
import { ArrowUp } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from '../button'
import { Spinner } from '../spinner'

export const PromptInput = React.forwardRef<HTMLFormElement, React.FormHTMLAttributes<HTMLFormElement>>(
  ({ className, ...props }, ref) => (
    <form
      ref={ref}
      data-slot="ai-prompt-input"
      className={cn(
        'mx-2.5 mb-2 flex flex-col gap-2 rounded-xl border border-border bg-card p-2.5 shadow-xs transition-all focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/20',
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
      'min-h-[44px] max-h-[140px] w-full resize-none border-0 bg-transparent px-0.5 py-0.5 text-[12px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none',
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
      className={cn('flex items-center justify-between gap-2 pt-0.5', className)}
      {...props}
    />
  ),
)
PromptInputFooter.displayName = 'PromptInputFooter'

export const PromptInputTools = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} data-slot="ai-prompt-tools" className={cn('flex min-w-0 items-center gap-1.5', className)} {...props} />
  ),
)
PromptInputTools.displayName = 'PromptInputTools'

export interface PromptInputSubmitProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  status?: 'ready' | 'submitted' | 'streaming'
}

export const PromptInputSubmit = React.forwardRef<HTMLButtonElement, PromptInputSubmitProps>(
  ({ status = 'ready', className, children, disabled, ...props }, ref) => {
    const busy = status === 'submitted' || status === 'streaming'
    return (
      <Button
        ref={ref}
        type="submit"
        variant="primary"
        size="icon"
        disabled={disabled || busy}
        className={cn('size-7 shrink-0 rounded-lg', className)}
        {...props}
      >
        {busy ? <Spinner className="size-3.5 text-primary-foreground" /> : children ?? <ArrowUp size={14} />}
      </Button>
    )
  },
)
PromptInputSubmit.displayName = 'PromptInputSubmit'
