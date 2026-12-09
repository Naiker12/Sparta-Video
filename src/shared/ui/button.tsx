import * as React from 'react'
import { cn } from '../lib/utils'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link' | 'primary' | 'pill'
  size?: 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg' | 'xs'
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center whitespace-nowrap rounded-lg text-xs font-medium ring-offset-background transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-45 select-none cursor-pointer',
          {
            'bg-secondary text-foreground hover:bg-input border border-border/50': variant === 'default' || variant === 'secondary',
            'bg-primary text-primary-foreground font-semibold hover:bg-primary-hover shadow-xs': variant === 'primary',
            'bg-destructive text-white hover:brightness-110 shadow-xs': variant === 'destructive',
            'border border-border/90 bg-transparent hover:bg-secondary/70 text-foreground': variant === 'outline',
            'hover:bg-secondary/70 text-muted-foreground hover:text-foreground': variant === 'ghost',
            'text-primary underline-offset-4 hover:underline': variant === 'link',
            'rounded-full px-3.5 py-1 font-semibold': variant === 'pill',
          },
          {
            'h-8 px-3.5 text-xs': size === 'default',
            'h-6 px-2 text-[11px] rounded-md': size === 'xs',
            'h-7 rounded-lg px-2.5 text-xs': size === 'sm',
            'h-9 rounded-xl px-4 text-xs font-medium': size === 'lg',
            'h-7 w-7 p-0': size === 'icon',
            'h-6 w-6 p-0 rounded-md': size === 'icon-sm',
            'h-10 w-10 p-0 rounded-full': size === 'icon-lg',
          },
          className
        )}
        {...props}
      />
    )
  }
)
Button.displayName = 'Button'
