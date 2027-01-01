import { useEffect, useRef, useState } from 'react'
import { Clock } from 'lucide-react'
import { SegmentedControl } from '@/components/SegmentedControl'
import { ThumbWheel } from '@/components/kit/ThumbWheel'
import { cn } from '@/lib/utils'
import type { ClockTime } from '@/lib/transaction-time'

type TimeField = 'hour' | 'minute'

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Steps one field, wrapping round at either end. */
function stepTime(time: ClockTime, field: TimeField, steps: number): ClockTime {
  const wrap = (n: number, size: number) => ((n % size) + size) % size
  return field === 'hour'
    ? { ...time, hour: wrap(time.hour - 1 + steps, 12) + 1 }
    : { ...time, minute: wrap(time.minute + steps, 60) }
}

/**
 * The shared time control: a clock display joined to a thumbwheel, set like the date field. Tap the hour or minute to
 * pick it, then turn the wheel to change it. AM/PM is a toggle beside it. Used for new and edited
 * transactions.
 */
export function TransactionTimePicker({
  value,
  onChange,
  label = 'Time',
}: {
  value: ClockTime
  onChange: (value: ClockTime) => void
  label?: string
}) {
  const [field, setField] = useState<TimeField>('minute')
  // A fast flick can report several steps before the next render, so build on the latest time.
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
  }, [value])
  const change = (next: ClockTime) => {
    latest.current = next
    onChange(next)
  }

  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <div className="field flex h-[52px] min-w-[150px] flex-1 select-none" style={{ padding: 0 }}>
        <div className="flex min-w-0 flex-1 items-center pl-4">
          <Clock aria-hidden="true" size={18} className="shrink-0 text-muted-foreground" />
          <DisplayField
            label="Hour"
            text={String(value.hour)}
            selected={field === 'hour'}
            onSelect={() => setField('hour')}
          />
          <span aria-hidden="true" className="-mx-1 -mt-0.5">
            :
          </span>
          <DisplayField
            label="Minute"
            text={pad2(value.minute)}
            selected={field === 'minute'}
            onSelect={() => setField('minute')}
          />
        </div>
        {/* Keyed so a wheel still rolling for one field never carries over to the other. */}
        <ThumbWheel
          key={field}
          label={field === 'hour' ? 'Hour wheel' : 'Minute wheel'}
          value={value[field]}
          min={field === 'hour' ? 1 : 0}
          max={field === 'hour' ? 12 : 59}
          valueText={field === 'hour' ? String(value.hour) : pad2(value.minute)}
          onStep={(steps) => change(stepTime(latest.current, field, steps))}
          className="flex w-12 shrink-0 cursor-ns-resize items-center justify-center rounded-[15px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          drumClassName="block h-[28px] w-[20px]"
        />
      </div>
      <div className="w-28 shrink-0 [&>div]:h-[52px]">
        <SegmentedControl
          label="AM or PM"
          options={['AM', 'PM']}
          value={value.period}
          onChange={(period) => change({ ...latest.current, period })}
        />
      </div>
    </div>
  )
}

function DisplayField({
  label,
  text,
  selected,
  onSelect,
}: {
  label: string
  text: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      aria-label={`${label} ${text}`}
      aria-pressed={selected}
      onClick={onSelect}
      // The full height to tap; only the figures are marked.
      className="group flex h-full items-center px-0.5 text-base tabular-nums focus-visible:outline-none"
    >
      <span
        className={cn(
          'rounded-[5px] px-1.5 py-1 leading-6 group-focus-visible:ring-2 group-focus-visible:ring-ring',
          selected && 'bg-white/12',
        )}
      >
        {text}
      </span>
    </button>
  )
}
