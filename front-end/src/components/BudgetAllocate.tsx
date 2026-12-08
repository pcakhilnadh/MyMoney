import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, Pencil } from 'lucide-react'
import { BudgetForm } from '@/components/BudgetForm'
import { MetalCard } from '@/components/kit'
import { useToggleHidden } from '@/components/useToggleHidden'
import type { Budget, Category } from '@/db/types'
import { allocationPlan, type AllocationRow } from '@/lib/budget'
import { TEXT_TONES } from '@/lib/budget-tones'
import type { CurrencyCode } from '@/lib/currency'
import { formatShortMinor } from '@/lib/money'

/** Categorical slots for the split bar, as in the spending breakdown. */
const SLOTS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9']
const OTHER = 'rgba(255,255,255,0.28)'
const sectionTitle = 'text-[11px] font-semibold tracking-[0.18em] text-white/60 uppercase'
const raised =
  'bg-gradient-to-br from-[#2a3260] to-[#1a2147] shadow-[3px_3px_8px_rgba(0,0,0,0.5),-1px_-1px_4px_rgba(148,176,255,0.1),inset_0_1px_0_rgba(255,255,255,0.1)] transition-[transform,box-shadow] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

const rowKey = (row: AllocationRow) => row.budget?.id ?? row.categoryId ?? row.name

/**
 * The plan: the monthly total split across categories, set or changed right in the list.
 * Budgets are always monthly; `yearly` shows the plan as a projection (× 12) next to the
 * year's spending, and edits there take yearly amounts that are saved monthly (÷ 12).
 */
export function BudgetAllocate({
  budgets,
  cats,
  spend,
  spendLabel,
  yearly = false,
  currency,
  onEditTotal,
}: {
  budgets: Budget[]
  cats: Category[]
  /** Net spend in the month or year shown, by category id. */
  spend: Map<string | null, number>
  /** e.g. "this month", "in Nov", "in 2026". */
  spendLabel: string
  yearly?: boolean
  currency: CurrencyCode
  onEditTotal: () => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const toggleHidden = useToggleHidden()
  const money = (minor: number) => formatShortMinor(minor, currency)
  const f = yearly ? 12 : 1
  const unit = yearly ? 'year' : 'month'
  const plan = allocationPlan(budgets, cats)
  const { total, allocated, left, over } = plan
  const budgeted = plan.rows.filter((r) => r.budget)
  const spentIn = (r: AllocationRow) => Math.max(spend.get(r.categoryId) ?? 0, 0)
  const totalSpent = [...spend.values()].reduce((sum, v) => sum + Math.max(v, 0), 0)
  // Without a budget: where money went (most first), then everything untouched.
  const spentUnbudgeted = plan.rows
    .filter((r) => !r.budget && spentIn(r) > 0)
    .sort((a, b) => spentIn(b) - spentIn(a))
  const idle = plan.rows.filter((r) => !r.budget && spentIn(r) <= 0)
  const byId = new Map(cats.map((c) => [c.id, c]))
  // Hidden expense categories, to show again; any budget they still hold stays in the plan.
  const hidden = cats
    .filter(
      (c) =>
        c.transaction_type === 'expense' &&
        c.status === 'active' &&
        c.is_hidden &&
        !plan.rows.some((r) => r.categoryId === c.id),
    )
    .sort((a, b) => a.name.localeCompare(b.name))

  // The split bar: each budgeted category's share of the total, then what's left.
  const scale = Math.max(total ?? 0, allocated, 1) * f
  const segments = [
    ...budgeted.map((r, i) => ({
      key: rowKey(r),
      label: r.name,
      value: r.perMonth * f,
      color: SLOTS[i] ?? OTHER,
    })),
    ...(left > 0
      ? [
          {
            key: 'left',
            label: 'Left to allocate',
            value: left * f,
            color: 'rgba(255,255,255,0.08)',
          },
        ]
      : []),
  ]

  function renderRow(row: AllocationRow, color: string | null) {
    const key = rowKey(row)
    const category = row.categoryId ? byId.get(row.categoryId) : undefined
    const spent = spentIn(row)
    const isOpen = open === key
    const detail = row.budget
      ? [
          yearly ? `${money(row.perMonth)} a month` : `${money(row.perMonth * 12)} a year`,
          total ? `${Math.round(row.share * 100)}% of total` : null,
        ]
      : []
    const meta = [...detail, spent > 0 ? `${money(spent)} spent ${spendLabel}` : null].filter(
      Boolean,
    )
    return (
      <li key={key} className="py-2.5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full"
            style={
              color ? { background: color } : { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.3)' }
            }
          />
          <div className="min-w-0 flex-1">
            {row.categoryId ? (
              <Link
                to={`/money/budgets/categories/${row.categoryId}`}
                className="block truncate text-[13px] font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {row.name}
              </Link>
            ) : (
              <span className="block truncate text-[13px] font-medium">{row.name}</span>
            )}
            {meta.length > 0 && (
              <p className="truncate text-[11px] text-muted-foreground">{meta.join(' · ')}</p>
            )}
          </div>
          {row.budget && (
            <span className="money shrink-0 text-sm font-semibold">
              {money(row.perMonth * f)}
              <span className="text-[11px] font-normal text-muted-foreground">
                {yearly ? '/yr' : '/mo'}
              </span>
            </span>
          )}
          {category && (
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={`${row.budget ? 'Edit' : 'Set'} ${row.name} budget`}
              onClick={() => setOpen(isOpen ? null : key)}
              className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${raised}`}
            >
              {row.budget ? <Pencil size={12} aria-hidden="true" /> : 'Set'}
            </button>
          )}
        </div>
        {isOpen && category && (
          <div className="mt-3 rounded-xl border border-white/10 bg-black/15 p-3">
            <BudgetForm
              key={`${key}-${unit}`}
              inline
              yearly={yearly}
              category={category}
              budgets={budgets}
              existing={row.budget ?? undefined}
              onDone={() => setOpen(null)}
            />
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="space-y-4">
      <MetalCard className="p-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className={sectionTitle}>{yearly ? 'Yearly plan' : 'Monthly plan'}</h2>
            <button
              type="button"
              onClick={onEditTotal}
              aria-label={total !== null ? 'Edit monthly budget' : 'Set monthly budget'}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${raised}`}
            >
              {total !== null ? (
                <>
                  <Pencil size={12} aria-hidden="true" />
                  Edit total
                </>
              ) : (
                'Set monthly budget'
              )}
            </button>
          </div>
          {total !== null ? (
            <>
              <div>
                <p className="text-[11px] text-muted-foreground">
                  {over > 0 ? 'Over-allocated by' : 'Left to allocate'}
                </p>
                <p
                  className="money text-2xl font-bold tracking-tight"
                  style={{ color: over > 0 ? TEXT_TONES.over : undefined }}
                >
                  {money((over > 0 ? over : left) * f)}
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="money font-semibold text-foreground">
                    {money(allocated * f)}
                  </span>{' '}
                  of <span className="money">{money(total * f)}</span> a {unit} allocated to{' '}
                  {budgeted.length} {budgeted.length === 1 ? 'category' : 'categories'}
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="money font-semibold text-foreground">{money(totalSpent)}</span>{' '}
                  spent {spendLabel}
                </p>
              </div>
              <div
                role="img"
                aria-label={`${yearly ? 'Yearly' : 'Monthly'} total split: ${segments
                  .map((s) => `${s.label} ${money(s.value)}`)
                  .join(', ')}`}
                className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-white/[0.04]"
              >
                {segments.map((s) => (
                  <span
                    key={s.key}
                    title={`${s.label} · ${money(s.value)}`}
                    className="h-full min-w-[3px]"
                    style={{ width: `${(s.value / scale) * 100}%`, background: s.color }}
                  />
                ))}
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Set a monthly total to split it across categories. You can still give categories their
              own budgets without one.
            </p>
          )}
        </div>
      </MetalCard>

      {budgeted.length > 0 && (
        <MetalCard className="p-4">
          <section aria-label="Allocated">
            <h2 className={sectionTitle}>
              Allocated <span className="font-medium text-white/35">{budgeted.length}</span>
            </h2>
            <ul className="mt-1 divide-y divide-white/8">
              {budgeted.map((r, i) => renderRow(r, SLOTS[i] ?? OTHER))}
            </ul>
          </section>
        </MetalCard>
      )}
      {spentUnbudgeted.length > 0 && (
        <MetalCard className="p-4">
          <section aria-label="Spent, not allocated">
            <h2 className={sectionTitle}>
              Spent, not allocated{' '}
              <span className="font-medium text-white/35">{spentUnbudgeted.length}</span>
            </h2>
            <ul className="mt-1 divide-y divide-white/8">
              {spentUnbudgeted.map((r) => renderRow(r, null))}
            </ul>
          </section>
        </MetalCard>
      )}
      {idle.length > 0 && (
        <MetalCard className="p-4">
          <section aria-label="No budget">
            <h2 className={sectionTitle}>
              No spend, no budget <span className="font-medium text-white/35">{idle.length}</span>
            </h2>
            <ul className="mt-1 divide-y divide-white/8">{idle.map((r) => renderRow(r, null))}</ul>
          </section>
        </MetalCard>
      )}
      {hidden.length > 0 && (
        <MetalCard className="p-4">
          <section aria-label="Hidden">
            <h2 className={sectionTitle}>
              Hidden <span className="font-medium text-white/35">{hidden.length}</span>
            </h2>
            <ul className="mt-1 divide-y divide-white/8">
              {hidden.map((c) => {
                const spent = Math.max(spend.get(c.id) ?? 0, 0)
                return (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full"
                      style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.15)' }}
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/money/budgets/categories/${c.id}`}
                        className="block truncate text-[13px] font-medium text-white/60 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        {c.name}
                      </Link>
                      {spent > 0 && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {money(spent)} spent {spendLabel}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Show ${c.name}`}
                      onClick={() => void toggleHidden(c, budgets)}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${raised}`}
                    >
                      <Eye size={12} aria-hidden="true" />
                      Show
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        </MetalCard>
      )}
      {plan.rows.length === 0 && hidden.length === 0 && (
        <p className="text-center text-xs text-muted-foreground">No expense categories yet.</p>
      )}
    </div>
  )
}
