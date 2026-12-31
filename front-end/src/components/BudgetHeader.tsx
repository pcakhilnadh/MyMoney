import type { ReactNode } from 'react'
import { Page } from '@/components/Page'
import { BudgetExport } from '@/components/BudgetExport'
import { PeriodPager } from '@/components/PeriodPager'
import { formatMonth, shiftMonth } from '@/lib/months'
import type { BudgetPeriod, useBudgetPeriod } from '@/lib/useBudgetPeriod'

const OPTIONS: { value: BudgetPeriod; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
]

/**
 * An iPhone-style control: a pill whose thumb, raised like the Export button, slides
 * to the picked side.
 */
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
      className="relative grid h-[38px] w-[116px] shrink-0 grid-cols-2 rounded-full border border-white/[0.06] bg-[#0a0e1a]/70 p-[3px]"
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-full bg-gradient-to-br from-[#2a3260] to-[#1a2147] shadow-[3px_3px_8px_rgba(0,0,0,0.5),-1px_-1px_4px_rgba(148,176,255,0.1),inset_0_1px_0_rgba(255,255,255,0.1)] transition-transform duration-250 ease-[cubic-bezier(0.3,0.9,0.3,1)] motion-reduce:transition-none ${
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
            value === option.value ? 'text-white' : 'text-white/55 hover:text-white/80'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** The layout of both budget pages: Export in the title bar, then which month or year. */
export function BudgetHeader({
  title,
  subtitle,
  state,
  back,
  children,
}: {
  title: string
  subtitle: string
  back?: string
  children: ReactNode
  state: ReturnType<typeof useBudgetPeriod>
}) {
  const { period, month, year, thisMonth, thisYear, update } = state
  return (
    <Page
      title={title}
      subtitle={subtitle}
      back={back}
      actions={<BudgetExport />}
      summary={
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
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
                shortLabel={`${formatMonth(month, 'short')} ${month.slice(0, 4)}`}
                unit="month"
                onPrev={() => update({ month: shiftMonth(month, -1) })}
                onNext={() => update({ month: shiftMonth(month, 1) })}
                canNext={month < thisMonth}
              />
            )}
          </div>
          <PeriodToggle value={period} onChange={(next) => update({ period: next })} />
        </div>
      }
    >
      {children}
    </Page>
  )
}
