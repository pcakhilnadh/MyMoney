import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, CategoryCombobox, CurrencyInput, MetalCard } from '@/components/kit'
import { BudgetForm } from '@/components/BudgetForm'
import { db } from '@/db/db'
import { budgetsRepo } from '@/db/repos'
import type { Budget, Category } from '@/db/types'
import {
  TOTAL_BUDGET_NAME,
  categoryBudgets,
  findBudgetFor,
  findTotalBudget,
  totalAllocated,
  totalBudgetError,
} from '@/lib/budget'
import { TEXT_TONES } from '@/lib/budget-tones'
import { formatMinor } from '@/lib/money'
import { currentMonth } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'
import { BackButton } from '@/nav/BackButton'
import { useBack } from '@/nav/useBack'

/**
 * Sets the overall monthly budget (`?total=1`) or a category budget (`?category=<id>`, or pick
 * one). Budgets are monthly; yearly figures are projections (× 12).
 */
export default function BudgetEditor() {
  const [params, setParams] = useSearchParams()
  const isTotal = params.get('total') === '1'
  const categoryId = params.get('category')
  const budgets = useLiveQuery(() => budgetsRepo.list(), [])
  const cats = useLiveQuery(() => db.categories.toArray(), [])

  if (budgets === undefined || cats === undefined)
    return (
      <div className="space-y-4">
        <BackButton fallback="/money/budgets" />
        <p className="text-muted-foreground">Loading…</p>
      </div>
    )

  if (isTotal) return <TotalForm budgets={budgets} />

  const choices = cats
    .filter((c) => c.transaction_type === 'expense' && c.status === 'active' && !c.is_hidden)
    .sort((a, b) => a.name.localeCompare(b.name))
  const category = categoryId ? cats.find((c) => c.id === categoryId) : undefined

  return (
    <div className="space-y-4">
      <BackButton fallback="/money/budgets" />
      {!category && (
        <>
          <h1 className="text-xl leading-tight font-semibold tracking-tight">New budget</h1>
          <CategoryCombobox
            value={null}
            options={choices.map((c) => c.name)}
            onChange={(name) => {
              const picked = choices.find((c) => c.name === name)
              if (picked) setParams({ category: picked.id }, { replace: true })
            }}
          />
        </>
      )}
      {category && <CategoryPage category={category} budgets={budgets} />}
    </div>
  )
}

function useDone() {
  return useBack('/money/budgets').go
}

/**
 * The overall monthly budget. Entered monthly only; the yearly figure is a projection (× 12).
 * Below it, how much of it the category budgets take and what is left unallocated.
 */
function TotalForm({ budgets }: { budgets: Budget[] }) {
  const { currency } = useCurrency()
  const done = useDone()
  const total = findTotalBudget(budgets)
  const [amount, setAmount] = useState(total?.amount_minor ?? 0)
  const allocated = totalAllocated(budgets)
  const categories = categoryBudgets(budgets).length
  const error = amount > 0 ? totalBudgetError(amount) : null
  const money = (minor: number) => formatMinor(minor, currency)
  const unallocated = amount - allocated
  const over = unallocated < 0
  const scale = Math.max(amount, allocated, 1)

  async function save() {
    if (totalBudgetError(amount)) return
    const values = {
      group_id: null,
      category_id: null,
      name: TOTAL_BUDGET_NAME,
      amount_minor: amount,
      currency,
      period: 'monthly' as const,
      period_start: `${currentMonth()}-01`,
      period_end: null,
      alert_threshold_percent: 80,
      is_active: true,
    }
    if (total) await budgetsRepo.update(total.id, values)
    else await budgetsRepo.create(values)
    done()
  }

  return (
    <div className="space-y-4">
      <BackButton fallback="/money/budgets" />
      <h1 className="text-xl leading-tight font-semibold tracking-tight">Monthly budget</h1>

      <MetalCard className="p-4">
        <div className="space-y-3">
          <CurrencyInput label="Monthly budget" value={amount} onChange={setAmount} error={error} />
          <div className="flex items-baseline justify-between gap-3 border-t border-white/10 pt-3">
            <span className="text-sm text-muted-foreground">Projected yearly budget</span>
            <span className="money text-sm font-semibold">{money(amount * 12)}</span>
          </div>
        </div>
      </MetalCard>

      <MetalCard className="p-4">
        <section aria-label="Split across categories" className="space-y-3">
          <h2 className="text-[11px] font-semibold tracking-[0.18em] text-white/60 uppercase">
            Split across categories
          </h2>
          <div
            role="img"
            aria-label={`${money(allocated)} allocated, ${over ? `${money(-unallocated)} over-allocated` : `${money(unallocated)} unallocated`}`}
            className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-white/[0.06]"
          >
            <span
              className="h-full rounded-l-full"
              style={{
                width: `${(Math.min(allocated, amount) / scale) * 100}%`,
                background: 'var(--primary)',
              }}
            />
            {over && (
              <span
                className="h-full rounded-r-full"
                style={{ width: `${(-unallocated / scale) * 100}%`, background: TEXT_TONES.over }}
              />
            )}
          </div>
          <dl className="space-y-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="flex items-center gap-2 text-muted-foreground">
                <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
                Allocated to {categories} {categories === 1 ? 'category' : 'categories'}
              </dt>
              <dd className="money font-semibold">{money(allocated)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt
                className="flex items-center gap-2"
                style={{ color: over ? TEXT_TONES.over : undefined }}
              >
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ background: over ? TEXT_TONES.over : 'rgba(255,255,255,0.25)' }}
                />
                <span className={over ? '' : 'text-muted-foreground'}>
                  {over ? 'Over-allocated by' : 'Unallocated'}
                </span>
              </dt>
              <dd
                className="money font-semibold"
                style={{ color: over ? TEXT_TONES.over : undefined }}
              >
                {money(Math.abs(unallocated))}
              </dd>
            </div>
          </dl>
        </section>
      </MetalCard>

      <Button className="w-full" disabled={amount <= 0} onClick={() => void save()}>
        Save monthly budget
      </Button>
    </div>
  )
}

function CategoryPage({ category, budgets }: { category: Category; budgets: Budget[] }) {
  const done = useDone()
  const navigate = useNavigate()
  return (
    <BudgetForm
      key={category.id}
      category={category}
      budgets={budgets}
      existing={findBudgetFor(budgets, category.id, category.name)}
      onDone={(result) =>
        result === 'removed' ? navigate('/money/budgets', { replace: true }) : done()
      }
    />
  )
}
