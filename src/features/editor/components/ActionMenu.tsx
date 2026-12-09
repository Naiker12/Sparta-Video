import { Menu } from '@base-ui/react/menu'
import { Check, ChevronDown } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Kbd } from '../../../shared/ui/kbd'

export type MenuEntry = { label: string; icon?: LucideIcon; shortcut?: string; checked?: boolean; disabled?: boolean; destructive?: boolean; onSelect: () => void } | { separator: true } | { heading: string }
type Props = {
  label: string
  children: ReactNode
  items: MenuEntry[]
  align?: 'start' | 'end'
  triggerClass?: string
  popupClass?: string
}

export function ActionMenu({
  label,
  children,
  items,
  align = 'end',
  triggerClass = 'subtle-button',
  popupClass = '',
}: Props) {
  const hasAnyIcon = items.some((it) => 'icon' in it && !!it.icon)

  return (
    <Menu.Root>
      <Menu.Trigger className={triggerClass} aria-label={label} title={label}>
        {children}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="menu-positioner z-[99999]" side="bottom" align={align} sideOffset={6}>
          <Menu.Popup
            className={`action-menu-popup z-[99999] min-w-[190px] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl outline-none select-none ${popupClass}`.trim()}
            aria-label={label}
          >
            {items.map((item, index) => {
              if ('separator' in item) {
                return (
                  <Menu.Separator
                    className="action-menu-separator my-1 h-px bg-border"
                    key={`separator-${index}`}
                  />
                )
              }
              if ('heading' in item) {
                return (
                  <div
                    className="action-menu-heading px-2.5 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider"
                    role="presentation"
                    key={`heading-${index}`}
                  >
                    {item.heading}
                  </div>
                )
              }
              const Icon = item.icon
              const content = (
                <div
                  className="flex flex-row items-center gap-2.5 w-full"
                  style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '10px', width: '100%' }}
                >
                  {hasAnyIcon &&
                    (Icon ? (
                      <Icon size={14} className="action-menu-icon shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
                    ) : (
                      <span className="w-3.5 shrink-0" aria-hidden="true" />
                    ))}
                  <span className="action-menu-label text-xs font-medium flex-1 text-left whitespace-nowrap">{item.label}</span>
                  {item.shortcut && <Kbd className="ml-auto h-4 min-w-4 px-1 text-[9.5px]">{item.shortcut}</Kbd>}
                  {item.checked !== undefined && (
                    <Menu.CheckboxItemIndicator className="menu-check-space ml-auto">
                      <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                    </Menu.CheckboxItemIndicator>
                  )}
                </div>
              )
              if (item.checked !== undefined) {
                return (
                  <Menu.CheckboxItem
                    key={item.label}
                    className={`action-menu-item group flex flex-row items-center w-full px-2.5 py-1.5 rounded-lg text-xs cursor-pointer outline-none transition-colors select-none ${
                      item.destructive
                        ? 'text-destructive hover:bg-destructive/15'
                        : 'text-foreground/90 hover:bg-secondary hover:text-foreground data-[highlighted]:bg-secondary data-[highlighted]:text-foreground'
                    } ${item.disabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}`}
                    style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', width: '100%' }}
                    checked={item.checked}
                    onCheckedChange={item.onSelect}
                    disabled={item.disabled}
                  >
                    {content}
                  </Menu.CheckboxItem>
                )
              }
              return (
                <Menu.Item
                  key={item.label}
                  className={`action-menu-item group flex flex-row items-center w-full px-2.5 py-1.5 rounded-lg text-xs cursor-pointer outline-none transition-colors select-none ${
                    item.destructive
                      ? 'text-destructive hover:bg-destructive/15'
                      : 'text-foreground/90 hover:bg-secondary hover:text-foreground data-[highlighted]:bg-secondary data-[highlighted]:text-foreground'
                  } ${item.disabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}`}
                  style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', width: '100%' }}
                  disabled={item.disabled}
                  onClick={item.onSelect}
                >
                  {content}
                </Menu.Item>
              )
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function MenuChevron() { return <ChevronDown size={12} aria-hidden="true" /> }
