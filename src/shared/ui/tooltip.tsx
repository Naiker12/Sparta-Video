import * as React from 'react'
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import { cn } from '../lib/utils'
import { Kbd } from './kbd'

export const TooltipProvider = BaseTooltip.Provider

export function Tooltip({
  content,
  shortcut,
  side = 'bottom',
  delay = 250,
  children,
}: {
  content: React.ReactNode
  shortcut?: string[]
  side?: 'top' | 'bottom' | 'left' | 'right'
  delay?: number
  children: React.ReactElement
}) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger delay={delay} render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={6} className="z-50">
          <BaseTooltip.Popup
            className={cn(
              'flex items-center gap-2 rounded-md border border-border/90 bg-popover px-2 py-1 text-[11px] font-medium text-popover-foreground shadow-md',
              'transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0',
            )}
          >
            <span>{content}</span>
            {shortcut && shortcut.length > 0 && (
              <span className="flex items-center gap-0.5">
                {shortcut.map((key) => (
                  <Kbd key={key} className="h-4 min-w-4 px-1 text-[9px]">
                    {key}
                  </Kbd>
                ))}
              </span>
            )}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  )
}
