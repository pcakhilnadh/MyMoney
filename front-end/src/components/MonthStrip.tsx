import { BAR_TONES } from '@/lib/budget-tones'

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/**
 * Twelve small bars, one per month. `limit` marks months over a monthly figure in coral;
 * months after `judged` (still to come) are left empty.
 */
export function MonthStrip({
  months,
  judged,
  limit,
  height = 28,
  label,
  showLetters = false,
}: {
  months: number[]
  judged: number
  limit: number | null
  height?: number
  label: string
  showLetters?: boolean
}) {
  const peak = Math.max(...months, limit ?? 0, 1)
  return (
    <div role="img" aria-label={label}>
      <div className="relative flex items-end gap-[3px]" style={{ height }}>
        {limit !== null && limit > 0 && (
          <span
            aria-hidden="true"
            className="absolute inset-x-0 border-t border-dashed border-white/25"
            style={{ bottom: `${(limit / peak) * 100}%` }}
          />
        )}
        {months.map((value, i) => {
          const future = i >= judged
          const over = limit !== null && value > limit
          return (
            <span
              key={i}
              title={`${MONTH_NAMES[i]}: ${value}`}
              className="flex-1 rounded-[2px]"
              style={{
                height: future ? 2 : `${Math.max((value / peak) * 100, value > 0 ? 6 : 4)}%`,
                minHeight: 2,
                background: future
                  ? 'rgba(255,255,255,0.06)'
                  : value <= 0
                    ? 'rgba(255,255,255,0.1)'
                    : over
                      ? BAR_TONES.over
                      : limit === null
                        ? BAR_TONES.none
                        : BAR_TONES.ok,
              }}
            />
          )
        })}
      </div>
      {showLetters && (
        <div aria-hidden="true" className="mt-1 flex gap-[3px]">
          {MONTHS.map((m, i) => (
            <span key={i} className="flex-1 text-center text-[9px] text-muted-foreground/70">
              {m}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
