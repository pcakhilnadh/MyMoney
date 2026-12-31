import type { MouseEvent, ReactNode } from 'react'
import { PiggyBank, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { BudgetSplitBar } from '@/components/BudgetSplitBar'
import { SplitBar } from '@/components/SplitBar'
import { categoryColor, OTHER_COLOR } from '@/lib/category-icon'
import type { CurrencyCode } from '@/lib/currency'
import { formatShortMinor } from '@/lib/money'
import type { MonthSpending } from '@/lib/month-spending'

const BAR_CATEGORIES = 4
const NAMED_CATEGORIES = 3

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[12.5px] text-muted-foreground">{label}</dt>
      <dd className="money truncate text-[15px] font-medium">{children}</dd>
    </div>
  )
}

/**
 * The top of Home. With a budget it answers first: what is left, or how far over. Without one it
 * says what was spent and where, and asks for a budget.
 */
export function SpendingOverview({
  data,
  currency,
  monthLabel,
  dayOfMonth,
  daysInMonth,
}: {
  data: MonthSpending
  currency: CurrencyCode
  monthLabel: string
  dayOfMonth: number
  daysInMonth: number
}) {
  const navigate = useNavigate()
  const { categories, spent, today, budget, safeToday } = data
  const money = (minor: number) => formatShortMinor(minor, currency)
  const over = budget !== null && spent > budget
  const empty = budget === null && spent === 0
  const daysLeft = daysInMonth - dayOfMonth + 1
  // No monthly budget yet: set one first. With a budget, go straight to allocating it.
  const path = budget === null ? '/money/budgets' : '/money/budgets/allocate'

  const parts = categories
    .slice(0, BAR_CATEGORIES)
    .map((item) => ({ ...item, color: categoryColor(item.name) }))
  const rest = categories.slice(BAR_CATEGORIES).reduce((sum, item) => sum + item.value, 0)
  if (rest > 0) parts.push({ name: 'Other categories', value: rest, color: OTHER_COLOR })

  let question = 'Left to spend'
  if (over) question = 'Over budget by'
  else if (empty) question = 'Nothing spent yet'
  else if (budget === null) question = 'Spent this month'

  const open = (to: string) => (event: MouseEvent) => {
    event.stopPropagation()
    navigate(to)
  }

  return (
    <section
      className="spending-overview cursor-pointer rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-primary"
      aria-label="Spending overview"
      role="link"
      tabIndex={0}
      onClick={() => navigate(path)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          navigate(path)
        }
      }}
    >
      <div className="flex justify-between gap-3 text-[13px] text-muted-foreground">
        <p>{monthLabel}</p>
        <p>{daysLeft === 1 ? 'Last day' : `${daysLeft} days left`}</p>
      </div>

      <p className="mt-5 text-[15px]">{question}</p>
      <p
        className={`money truncate text-[clamp(44px,14vw,56px)] leading-[1.1] font-bold tracking-[-0.045em] ${over ? 'text-over' : 'text-white'}`}
      >
        {money(budget === null ? spent : Math.abs(budget - spent))}
      </p>

      {budget !== null && (
        <>
          <BudgetSplitBar
            spent={spent}
            budget={budget}
            color="var(--primary)"
            className="mt-3.5 h-2.5"
          />
          <div className="money mt-2 flex justify-between gap-3 text-[13px] text-muted-foreground">
            <p>{money(spent)} spent</p>
            <p>{money(budget)} budget</p>
          </div>
        </>
      )}

      {budget === null && !empty && (
        <>
          <SplitBar
            parts={parts}
            label={`Spent on ${categories.map((c) => `${c.name} ${money(c.value)}`).join(', ')}`}
            className="mt-3.5 h-2.5"
          />
          <ul
            aria-hidden="true"
            className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-muted-foreground"
          >
            {parts.slice(0, NAMED_CATEGORIES).map((part) => (
              <li key={part.name} className="flex min-w-0 items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-full" style={{ background: part.color }} />
                <span className="truncate">{part.name}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {!empty && (
        <dl className="mt-5 grid grid-cols-[auto_auto_minmax(0,auto)] justify-between gap-3">
          <Fact label="Spent today">{today > 0 ? money(today) : 'Nothing yet'}</Fact>
          {budget === null ? (
            <Fact label="A day, on average">{money(Math.round(spent / dayOfMonth))}</Fact>
          ) : (
            <Fact label="Safe today">{over ? 'Nothing left' : money(safeToday ?? 0)}</Fact>
          )}
          <Fact label="Most went to">{categories[0]?.name ?? '–'}</Fact>
        </dl>
      )}

      {empty && (
        <button
          type="button"
          onClick={open('/money/expenses/new')}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-primary text-[15px] font-semibold text-[#07101f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Plus size={19} aria-hidden="true" />
          Add your first expense
        </button>
      )}

      {budget === null && (
        <div className="mt-5 flex items-center gap-3 rounded-[16px] bg-[#0a101e]/45 p-3 pl-3.5">
          <PiggyBank size={24} aria-hidden="true" className="shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold">No budget yet</p>
            <p className="text-[13px] leading-snug text-muted-foreground">
              Set a budget to see what is left to spend each day.
            </p>
          </div>
          <button
            type="button"
            onClick={open('/money/budgets/edit?total=1')}
            className={`h-11 shrink-0 rounded-[12px] px-4 text-[14.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${empty ? 'bg-white/10' : 'bg-primary text-[#07101f]'}`}
          >
            Set budget
          </button>
        </div>
      )}
    </section>
  )
}
