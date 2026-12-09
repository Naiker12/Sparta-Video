import { type ReactNode, type RefObject } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'

export interface VirtualizedMessageListProps<T extends { id: string }> {
  items: T[]
  scrollElementRef: RefObject<HTMLDivElement | null>
  renderItem: (item: T, index: number) => ReactNode
  estimateSize?: number
  overscan?: number
}

/**
 * Virtualized chat message list powered by `@tanstack/react-virtual`.
 * Keeps DOM node count bounded (~10–15 mounted items) even with 500+ messages.
 */
export function VirtualizedMessageList<T extends { id: string }>({
  items,
  scrollElementRef,
  renderItem,
  estimateSize = 120,
  overscan = 4,
}: VirtualizedMessageListProps<T>) {
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollElementRef.current,
    estimateSize: () => estimateSize,
    overscan,
    initialRect: { width: 380, height: 640 },
    getItemKey: (index) => items[index]?.id ?? index,
  })

  const virtualItems = virtualizer.getVirtualItems()

  // Fallback for environments where the scroll container has not been measured yet (e.g. hidden tab / jsdom)
  if (virtualItems.length === 0 && items.length > 0) {
    const startIdx = Math.max(0, items.length - 15)
    return (
      <div data-slot="virtual-message-list" className="w-full">
        {items.slice(startIdx).map((item, offset) => (
          <div key={item.id} data-index={startIdx + offset} className="pb-2.5">
            {renderItem(item, startIdx + offset)}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div
      data-slot="virtual-message-list"
      style={{
        height: virtualizer.getTotalSize(),
        position: 'relative',
        width: '100%',
      }}
    >
      {virtualItems.map((virtualRow) => {
        const item = items[virtualRow.index]
        if (!item) return null
        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              transform: `translateY(${virtualRow.start}px)`,
            }}
            className="pb-2.5"
          >
            {renderItem(item, virtualRow.index)}
          </div>
        )
      })}
    </div>
  )
}
