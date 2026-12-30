import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Bell } from 'lucide-react'

/** One message: an icon, a heading, a line below it and one button. All look the same. */
export interface ToastItem {
  id: string
  /** What screen readers call it. */
  label: string
  icon: ReactNode
  title: string
  text: ReactNode
  button: {
    text: string
    /** For screen readers, when the text alone says too little. */
    label?: string
    disabled?: boolean
    onClick: () => void
  }
  /** Can't be dismissed, so screens leave room for it (see index.css). */
  permanent?: boolean
}

const GAP = 8
const PEEK = 9
const MOTION =
  'transition-[transform,height,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1.15,0.36,1)] motion-reduce:transition-none'
const BUTTON =
  'flex h-9 w-24 shrink-0 items-center justify-center rounded-lg bg-[#4b8bff] text-sm font-semibold text-[#08101f]'
const PILE = 'pile'

/**
 * Messages above the bottom bar. One shows as it is; several wait behind a card with their
 * number, like a phone's notifications. A tap spreads them upwards, and a tap elsewhere piles
 * them up again.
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
  const piled = many && !spread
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

  const height = (id: string) => heights[id] ?? 0
  const measured = (id: string) => (value: number) =>
    setHeights((all) => (all[id] === value ? all : { ...all, [id]: value }))
  const below = (index: number) =>
    items.slice(0, index).reduce((sum, item) => sum + height(item.id) + GAP, 0)
  // The edges of at most two cards show behind the one with the number.
  const step = (index: number) => Math.min(index + 1, 2)
  const total = piled ? height(PILE) + PEEK * step(items.length) : below(items.length) - GAP

  return (
    <div ref={stack} className={`relative ${MOTION}`} style={{ height: Math.max(0, total) }}>
      {[...items, ...leaving].map((item, index) => {
        const gone = index >= items.length
        return (
          <Card
            key={item.id}
            off={gone || piled}
            style={{
              zIndex: gone ? 0 : 10 - index,
              height: (piled ? height(PILE) : height(item.id)) || undefined,
              opacity: gone || (piled && index > 1) ? 0 : 1,
              transform: gone
                ? 'translateY(10px) scale(0.96)'
                : piled
                  ? `translateY(${-PEEK * step(index)}px) scale(${1 - 0.05 * step(index)})`
                  : `translateY(${-below(index)}px)`,
            }}
          >
            <Toast
              {...item}
              hidden={piled}
              onHeight={measured(item.id)}
              action={
                <button
                  type="button"
                  aria-label={item.button.label}
                  disabled={item.button.disabled}
                  onClick={item.button.onClick}
                  className={`${BUTTON} focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-70`}
                >
                  {item.button.text}
                </button>
              }
            />
          </Card>
        )
      })}
      {many && (
        <Card
          off={spread}
          style={{
            zIndex: 20,
            height: height(PILE) || undefined,
            opacity: spread ? 0 : 1,
            transform: spread ? 'scale(0.96)' : 'none',
          }}
        >
          <Toast
            label="Notifications"
            icon={<Bell size={18} />}
            title={`${items.length} Notifications`}
            text="Tap to see them all."
            onHeight={measured(PILE)}
            action={
              <>
                <span aria-hidden="true" className={BUTTON}>
                  View
                </span>
                {/* The whole card is the button. */}
                <button
                  type="button"
                  aria-label={`View ${items.length} notifications`}
                  onClick={() => onOpenChange(true)}
                  className="absolute inset-0 rounded-xl focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none focus-visible:ring-inset"
                />
              </>
            }
          />
        </Card>
      )}
    </div>
  )
}

function Card({
  off,
  style,
  children,
}: {
  /** Out of reach: behind the pile's card, or on its way out. */
  off: boolean
  style: CSSProperties
  children: ReactNode
}) {
  return (
    <div
      inert={off}
      style={style}
      className={`app-toast absolute inset-x-0 bottom-0 origin-top overflow-hidden rounded-xl ${MOTION} ${off ? 'pointer-events-none' : 'pointer-events-auto'}`}
    >
      {children}
    </div>
  )
}

function Toast({
  label,
  icon,
  title,
  text,
  permanent,
  action,
  hidden = false,
  onHeight,
}: Omit<ToastItem, 'id' | 'button'> & {
  action: ReactNode
  hidden?: boolean
  onHeight: (height: number) => void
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
      aria-label={label}
      data-update-prompt={permanent ? '' : undefined}
      className={`relative flex min-h-16 animate-in items-center gap-3 px-4 py-2.5 transition-opacity duration-300 fade-in-0 slide-in-from-bottom-2 ${hidden ? 'opacity-0' : ''}`}
    >
      <span aria-hidden="true" className="shrink-0 text-[#8fbaff]">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold break-words">{title}</p>
        <p className="text-xs break-words text-[#b3c3e2]">{text}</p>
      </div>
      {action}
    </aside>
  )
}
