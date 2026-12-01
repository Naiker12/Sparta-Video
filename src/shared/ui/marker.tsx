import * as React from 'react'
import { cn } from '../lib/utils'

export const Marker = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="marker"
      className={cn('inline-flex items-center gap-2 text-xs leading-none', className)}
      {...props}
    />
  ),
)
Marker.displayName = 'Marker'

export const MarkerIcon = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(
  ({ className, ...props }, ref) => (
    <span
      ref={ref}
      data-slot="marker-icon"
      className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/12 text-primary', className)}
      {...props}
    />
  ),
)
MarkerIcon.displayName = 'MarkerIcon'

export const MarkerContent = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(
  ({ className, ...props }, ref) => (
    <span
      ref={ref}
      data-slot="marker-content"
      className={cn('min-w-0 font-medium tracking-tight', className)}
      {...props}
    />
  ),
)
MarkerContent.displayName = 'MarkerContent'
