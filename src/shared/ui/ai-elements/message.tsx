import * as React from 'react'
import { cn } from '../../lib/utils'

export interface MessageProps extends React.HTMLAttributes<HTMLElement> {
  from: 'user' | 'assistant'
}

export const Message = React.forwardRef<HTMLElement, MessageProps>(
  ({ from, className, ...props }, ref) => (
    <article
      ref={ref}
      data-slot="ai-message"
      data-from={from}
      className={cn(
        'group flex w-full items-start gap-2.5 py-1.5',
        from === 'user' ? 'justify-end' : 'justify-start',
        className,
      )}
      {...props}
    />
  ),
)
Message.displayName = 'Message'

export const MessageAvatar = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(
  ({ className, ...props }, ref) => (
    <span
      ref={ref}
      data-slot="ai-message-avatar"
      className={cn(
        'mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/12 text-primary',
        className,
      )}
      {...props}
    />
  ),
)
MessageAvatar.displayName = 'MessageAvatar'

export interface MessageContentProps extends React.HTMLAttributes<HTMLDivElement> {
  from?: 'user' | 'assistant'
}

export const MessageContent = React.forwardRef<HTMLDivElement, MessageContentProps>(
  ({ from = 'assistant', className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-message-content"
      className={cn(
        'min-w-0 break-words text-[12.5px] leading-relaxed text-foreground',
        from === 'user'
          ? 'max-w-[86%] rounded-2xl rounded-br-md border border-border/70 bg-secondary/80 px-3.5 py-2'
          : 'flex-1 max-w-[calc(100%-32px)] px-0.5 py-0.5',
        className,
      )}
      {...props}
    />
  ),
)
MessageContent.displayName = 'MessageContent'

export const MessageActions = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="ai-message-actions"
      className={cn('mt-1.5 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100', className)}
      {...props}
    />
  ),
)
MessageActions.displayName = 'MessageActions'

export const MessageAction = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { tooltip?: string }
>(({ className, tooltip, 'aria-label': ariaLabel, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    title={tooltip}
    aria-label={ariaLabel ?? tooltip}
    className={cn(
      'inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-40 cursor-pointer',
      className,
    )}
    {...props}
  />
))
MessageAction.displayName = 'MessageAction'
