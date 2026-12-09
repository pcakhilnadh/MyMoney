import { Clock } from 'lucide-react'
import { Select } from '@/components/kit'
import { SegmentedControl } from '@/components/SegmentedControl'
import type { ClockTime } from '@/lib/transaction-time'

const HOURS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))
const MINUTES = Array.from({ length: 60 }, (_, i) => ({
  value: String(i),
  label: String(i).padStart(2, '0'),
}))

/** Hour, minute and AM/PM, in 12-hour form. */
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
    <div role="group" aria-label={label} className="space-y-1.5">
      {showLabel && <span className="label">{label}</span>}
      <div className="flex items-center gap-2">
        <Clock aria-hidden="true" size={18} className="shrink-0 text-muted-foreground" />
        <Select
          aria-label="Hour"
          className="w-20"
          value={String(value.hour)}
          onValueChange={(v) => v && onChange({ ...value, hour: Number(v) })}
          options={HOURS}
        />
        <span aria-hidden="true" className="font-semibold text-muted-foreground">
          :
        </span>
        <Select
          aria-label="Minute"
          className="w-20"
          value={String(value.minute)}
          onValueChange={(v) => v && onChange({ ...value, minute: Number(v) })}
          options={MINUTES}
        />
        <div className="w-28 shrink-0">
          <SegmentedControl
            label="AM or PM"
            options={['AM', 'PM']}
            value={value.period}
            onChange={(period) => onChange({ ...value, period })}
          />
        </div>
      </div>
    </div>
  )
}
