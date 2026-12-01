import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../lib/utils'

export interface SpinnerProps extends React.ComponentProps<typeof Loader2> {
  label?: string
}

export function Spinner({ className, label = 'Loading', ...props }: SpinnerProps) {
  return (
    <Loader2
      role="status"
      aria-label={label}
      className={cn('size-3.5 animate-spin text-primary shrink-0', className)}
      {...props}
    />
  )
}
