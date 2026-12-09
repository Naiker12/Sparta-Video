import * as React from 'react'
import { cn } from '../lib/utils'

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'blue' | 'pill'
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
        {
          'border-border/60 bg-secondary/80 text-foreground hover:bg-input': variant === 'default',
          'border-transparent bg-muted text-muted-foreground': variant === 'secondary',
          'border-destructive/30 bg-destructive/15 text-destructive': variant === 'destructive',
          'border-border/90 text-foreground': variant === 'outline',
          'border-primary/25 bg-primary/15 text-primary': variant === 'blue',
          'rounded-full border-border/80 bg-secondary/75 px-2.5 py-0.5 text-xs font-medium text-foreground': variant === 'pill',
        },
        className,
      )}
      {...props}
    />
  )
}
