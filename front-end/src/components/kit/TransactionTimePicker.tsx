import { useEffect, useRef } from 'react'
import { Clock } from 'lucide-react'
import type { ClockTime } from '@/lib/transaction-time'

const HOURS = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))
const MINUTES = Array.from({ length: 60 }, (_, i) => ({
  value: i,
  label: String(i).padStart(2, '0'),
}))
const PERIODS: { value: ClockTime['period']; label: string }[] = [
  { value: 'AM', label: 'AM' },
  { value: 'PM', label: 'PM' },
]

/** Height of one wheel row, in px. Three rows show: previous, selected, next. */
const ROW_HEIGHT = 40

/**
 * One scrollable wheel column. Scrolling (or tapping a neighbouring value, or
 * arrow keys when focused) moves the centred value; the centred row is the
 * selected one. The column is fluid (`flex-1 min-w-0`) so the picker never
 * overflows its container, however narrow the screen or row it sits in.
 */
function WheelColumn<T extends string | number>({
  ariaLabel,
  options,
  value,
  onChange,
}: {
  ariaLabel: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedIndex = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  )

  // Keep the wheel centred on the value when it changes from outside this
  // column (initial mount, form reset). When the change came from scrolling
  // this column, the scroll position already matches, so this is a no-op and
  // never fights the user's finger.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const target = selectedIndex * ROW_HEIGHT
    if (Math.abs(scroller.scrollTop - target) > 2) {
      scroller.scrollTop = target
    }
  }, [selectedIndex])

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current)
    },
    [],
  )

  function handleScroll() {
    const scroller = scrollerRef.current
    if (!scroller) return
    if (settleTimer.current) clearTimeout(settleTimer.current)
    // Wait for the scroll to settle (snap does the final alignment), then
    // commit whichever value landed in the centre.
    settleTimer.current = setTimeout(() => {
      const index = Math.min(
        Math.max(Math.round(scroller.scrollTop / ROW_HEIGHT), 0),
        options.length - 1,
      )
      const option = options[index]
      if (option && option.value !== value) onChange(option.value)
    }, 80)
  }

  function choose(index: number) {
    const clamped = Math.min(Math.max(index, 0), options.length - 1)
    scrollerRef.current?.scrollTo({ top: clamped * ROW_HEIGHT, behavior: 'smooth' })
    const option = options[clamped]
    if (option && option.value !== value) onChange(option.value)
  }

  return (
    <div
      ref={scrollerRef}
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={0}
      onScroll={handleScroll}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
          event.preventDefault()
          choose(selectedIndex + 1)
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
          event.preventDefault()
          choose(selectedIndex - 1)
        }
      }}
      className="h-[120px] min-w-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-xl outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-scrollbar]:hidden"
    >
      {/* Spacers let the first and last values reach the centre row. */}
      <div aria-hidden="true" className="h-10 shrink-0 snap-center" />
      {options.map((option, index) => {
        const selected = index === selectedIndex
        return (
          <button
            key={String(option.value)}
            type="button"
            role="option"
            aria-selected={selected}
            tabIndex={-1}
            onClick={() => choose(index)}
            className={`flex h-10 w-full shrink-0 snap-center items-center justify-center text-base transition-colors ${
              selected
                ? 'font-bold text-foreground'
                : 'font-medium text-muted-foreground/60 hover:text-muted-foreground'
            }`}
          >
            {option.label}
          </button>
        )
      })}
      <div aria-hidden="true" className="h-10 shrink-0 snap-center" />
    </div>
  )
}

/**
 * Hour, minute and AM/PM as scroll wheels, in 12-hour form. Shared by the
 * new-transaction form and the edit-transaction screen so both pick time the
 * same way; the value stays a `ClockTime`, so stored timestamps are unchanged.
 */
export function TransactionTimePicker({
  value,
  onChange,
  label = 'Time',
  showLabel = true,
}: {
  value: ClockTime
  onChange: (value: ClockTime) => void
  label?: string
  showLabel?: boolean
}) {
  return (
    <div role="group" aria-label={label} className="w-full min-w-0 max-w-full space-y-1.5">
      {showLabel && <span className="label">{label}</span>}
      <div className="relative flex w-full min-w-0 max-w-full items-center gap-1 overflow-hidden rounded-2xl border border-border/60 bg-card/60 px-2">
        {/* Centre band marking the selected row of each wheel. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 top-1/2 h-10 -translate-y-1/2 rounded-xl border-y border-border bg-primary/10"
        />
        <Clock aria-hidden="true" size={18} className="relative shrink-0 text-muted-foreground" />
        <WheelColumn
          ariaLabel="Hour"
          options={HOURS}
          value={value.hour}
          onChange={(hour) => onChange({ ...value, hour })}
        />
        <span aria-hidden="true" className="relative shrink-0 font-semibold text-muted-foreground">
          :
        </span>
        <WheelColumn
          ariaLabel="Minute"
          options={MINUTES}
          value={value.minute}
          onChange={(minute) => onChange({ ...value, minute })}
        />
        <WheelColumn
          ariaLabel="AM or PM"
          options={PERIODS}
          value={value.period}
          onChange={(period) => onChange({ ...value, period })}
        />
      </div>
    </div>
  )
}
