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
          'border-transparent bg-secondary text-foreground hover:bg-input': variant === 'default',
          'border-transparent bg-muted text-muted-foreground': variant === 'secondary',
          'border-transparent bg-destructive text-destructive-foreground': variant === 'destructive',
          'border-border text-foreground': variant === 'outline',
          'border-transparent bg-primary text-primary-foreground shadow-xs': variant === 'blue',
          'rounded-full border-border bg-secondary/70 px-2.5 py-0.5 text-xs font-medium text-foreground': variant === 'pill',
        },
        className,
      )}
      {...props}
    />
  )
}
