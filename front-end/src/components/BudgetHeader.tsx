import { BudgetExport } from '@/components/BudgetExport'
import { PeriodPager } from '@/components/PeriodPager'
import { PageHeader } from '@/components/kit'
import { formatMonth, shiftMonth } from '@/lib/months'
import type { BudgetPeriod, useBudgetPeriod } from '@/lib/useBudgetPeriod'

const OPTIONS: { value: BudgetPeriod; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
]

/** An iPhone-style control: a pill whose blue thumb slides to the picked side. */
function PeriodToggle({
  value,
  onChange,
}: {
  value: BudgetPeriod
  onChange: (next: BudgetPeriod) => void
}) {
  return (
    <div
      role="group"
      aria-label="Budget period"
      className="relative grid h-8 w-[108px] shrink-0 grid-cols-2 rounded-full bg-[#0a0e1a] p-0.5 ring-1 ring-primary/25 ring-inset"
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-gradient-to-b from-[#76a8ff] to-primary shadow-[0_2px_6px_rgba(0,0,0,0.35)] transition-transform duration-250 ease-[cubic-bezier(0.3,0.9,0.3,1)] motion-reduce:transition-none ${
          value === 'year' ? 'translate-x-full' : ''
        }`}
      />
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`relative rounded-full text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none ${
            value === option.value ? 'text-[#08101f]' : 'text-white/70 hover:text-white'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** The top of both budget pages: title, Month / Year, Export, and which month or year. */
export function BudgetHeader({
  title,
  subtitle,
  state,
}: {
  title: string
  subtitle?: string
  state: ReturnType<typeof useBudgetPeriod>
}) {
  const { period, month, year, thisMonth, thisYear, update } = state
  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <PageHeader title={title} />
          <div className="flex items-center gap-2">
            <PeriodToggle value={period} onChange={(next) => update({ period: next })} />
            <BudgetExport />
          </div>
        </div>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {period === 'year' ? (
        <PeriodPager
          label={String(year)}
          unit="year"
          onPrev={() => update({ year: String(year - 1) })}
          onNext={() => update({ year: String(year + 1) })}
          canNext={year < thisYear}
        />
      ) : (
        <PeriodPager
          label={formatMonth(month)}
          unit="month"
          onPrev={() => update({ month: shiftMonth(month, -1) })}
          onNext={() => update({ month: shiftMonth(month, 1) })}
          canNext={month < thisMonth}
        />
      )}
    </div>
  )
}
