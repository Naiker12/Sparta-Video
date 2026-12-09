import * as React from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'

export const Suggestions = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} data-slot="ai-suggestions" className={cn('flex flex-col gap-1.5', className)} {...props} />
  ),
)
Suggestions.displayName = 'Suggestions'

export interface SuggestionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode
  suggestion?: string
}

export const Suggestion = React.forwardRef<HTMLButtonElement, SuggestionProps>(
  ({ icon, children, className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      data-slot="ai-suggestion"
      className={cn(
        'group flex w-full items-center gap-2.5 rounded-xl border border-border/75 bg-secondary/30 px-3 py-2 text-left text-[11.5px] font-medium text-foreground transition-all hover:border-foreground/15 hover:bg-secondary/65 cursor-pointer',
        className,
      )}
      {...props}
    >
      {icon && (
        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-secondary/70 text-muted-foreground transition-colors group-hover:border-primary/35 group-hover:bg-primary/12 group-hover:text-primary">
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ChevronRight size={12} className="shrink-0 text-muted-foreground opacity-60 transition-all group-hover:translate-x-0.5 group-hover:text-foreground group-hover:opacity-100" />
    </button>
  ),
)
Suggestion.displayName = 'Suggestion'
