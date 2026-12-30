import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** One message. Its `id` stays the same while its words change. */
export interface ToastItem {
  id: string
  /** What screen readers call it. */
  label: string
  icon?: ReactNode
  title: string
  text?: ReactNode
  actions?: ReactNode
  /** Can't be dismissed, so screens leave room for it (see index.css). */
  permanent?: boolean
}

export const TOAST_ACTION =
  'flex shrink-0 items-center gap-1.5 rounded-lg bg-[#4b8bff] px-3 py-2 text-sm font-semibold text-[#08101f] focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-70'

const GAP = 8
const PEEK = 9
const MOTION =
  'transition-[transform,height,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1.15,0.36,1)] motion-reduce:transition-none'

/**
 * Messages above the bottom bar, the first in front. Several sit in a pile, like a phone's
 * notifications; a tap spreads them upwards, and a tap elsewhere piles them up again.
 */
export function ToastStack({
  items,
  open,
  onOpenChange,
}: {
  items: ToastItem[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const stack = useRef<HTMLDivElement>(null)
  const [heights, setHeights] = useState<Record<string, number>>({})
  // Those that just went stay a moment, to fade out.
  const [shown, setShown] = useState(items)
  const [leaving, setLeaving] = useState<ToastItem[]>([])
  if (shown.map((item) => item.id).join() !== items.map((item) => item.id).join()) {
    setShown(items)
    setLeaving(shown.filter((old) => !items.some((item) => item.id === old.id)))
  }
  useEffect(() => {
    if (leaving.length === 0) return
    const timer = setTimeout(() => setLeaving([]), 250)
    return () => clearTimeout(timer)
  }, [leaving])

  const many = items.length > 1
  const spread = open && many
  useEffect(() => {
    if (open && !many) onOpenChange(false)
  }, [open, many, onOpenChange])
  useEffect(() => {
    if (!spread) return
    const onPointer = (event: PointerEvent) => {
      if (!stack.current?.contains(event.target as Node)) onOpenChange(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [spread, onOpenChange])

  if (items.length === 0 && leaving.length === 0) return null

  const height = (item: ToastItem) => heights[item.id] ?? 0
  const front = items[0] ? height(items[0]) : 0
  const below = (index: number) =>
    items.slice(0, index).reduce((sum, item) => sum + height(item) + GAP, 0)
  const total = spread
    ? below(items.length) - GAP
    : front + PEEK * Math.max(0, Math.min(items.length, 3) - 1)

  return (
    <div ref={stack} className={`relative ${MOTION}`} style={{ height: total }}>
      {[...items, ...leaving].map((item, index) => {
        const gone = index >= items.length
        const behind = !gone && index > 0 && !spread
        return (
          <div
            key={item.id}
            inert={behind || gone}
            className={`app-toast absolute inset-x-0 bottom-0 origin-top overflow-hidden rounded-xl ${MOTION} ${gone ? 'pointer-events-none' : 'pointer-events-auto'}`}
            style={{
              zIndex: gone ? 0 : 10 - index,
              height: (behind ? front : height(item)) || undefined,
              opacity: gone || (behind && index > 2) ? 0 : 1,
              transform: gone
                ? 'translateY(10px) scale(0.96)'
                : spread
                  ? `translateY(${-below(index)}px)`
                  : `translateY(${-PEEK * index}px) scale(${1 - 0.05 * index})`,
            }}
          >
            <Toast
              item={item}
              hidden={behind}
              onHeight={(value) =>
                setHeights((all) => (all[item.id] === value ? all : { ...all, [item.id]: value }))
              }
              toggle={
                index === 0 && many
                  ? {
                      label: spread ? 'Show fewer messages' : `Show all ${items.length} messages`,
                      count: items.length,
                      open: spread,
                      onClick: () => onOpenChange(!spread),
                    }
                  : undefined
              }
            />
          </div>
        )
      })}
    </div>
  )
}

function Toast({
  item,
  hidden,
  onHeight,
  toggle,
}: {
  item: ToastItem
  hidden: boolean
  onHeight: (height: number) => void
  toggle?: { label: string; count: number; open: boolean; onClick: () => void }
}) {
  const card = useRef<HTMLElement>(null)
  const report = useRef(onHeight)
  useLayoutEffect(() => {
    report.current = onHeight
  })
  useLayoutEffect(() => {
    const element = card.current!
    // The border of the card around it is 1px on each side.
    const measure = () => report.current(element.offsetHeight + 2)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <aside
      ref={card}
      role="status"
      aria-label={item.label}
      data-update-prompt={item.permanent ? '' : undefined}
      className={`relative flex animate-in items-center gap-3 px-4 py-3 transition-opacity duration-300 fade-in-0 slide-in-from-bottom-2 ${hidden ? 'opacity-0' : ''}`}
    >
      {item.icon && (
        <span aria-hidden="true" className="shrink-0 text-[#8fbaff]">
          {item.icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold break-words">{item.title}</p>
        {item.text && <p className="text-xs text-[#b3c3e2]">{item.text}</p>}
        {toggle && !toggle.open && (
          <p aria-hidden="true" className="mt-0.5 text-xs text-[#b3c3e2]">
            +{toggle.count - 1} more
          </p>
        )}
      </div>
      {toggle && (
        <button
          type="button"
          aria-label={toggle.label}
          aria-expanded={toggle.open}
          onClick={toggle.onClick}
          className="absolute inset-0 rounded-xl focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none focus-visible:ring-inset"
        />
      )}
      {item.actions && (
        <div className="relative flex shrink-0 items-center gap-1">{item.actions}</div>
      )}
    </aside>
  )
}
