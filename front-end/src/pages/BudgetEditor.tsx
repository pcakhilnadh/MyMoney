import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, CategoryCombobox, CurrencyInput, MetalCard, PageHeader } from '@/components/kit'
import { BudgetForm } from '@/components/BudgetForm'
import { db } from '@/db/db'
import { budgetsRepo } from '@/db/repos'
import type { Budget, Category } from '@/db/types'
import {
  TOTAL_BUDGET_NAME,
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
 * Sets the monthly total (`?total=1`) or a category budget (`?category=<id>`, or pick one).
 * A category budget is monthly, yearly (calendar year) or for a date range; yearly and monthly
 * amounts convert ×12 / ÷12 when switching.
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
          <PageHeader title="New budget" subtitle="Choose a category to budget for." />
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

function TotalForm({ budgets }: { budgets: Budget[] }) {
  const { currency } = useCurrency()
  const done = useDone()
  const total = findTotalBudget(budgets)
  const [amount, setAmount] = useState(total?.amount_minor ?? 0)
  const allocated = totalAllocated(budgets)
  const error = amount > 0 ? totalBudgetError(amount) : null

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
      <PageHeader title="Monthly total" />
      <MetalCard className="space-y-3 p-4">
        <CurrencyInput label="Monthly total" value={amount} onChange={setAmount} error={error} />
        {amount > 0 && (
          <p className="text-xs text-muted-foreground">
            <span className="money font-semibold text-foreground">
              {formatMinor(amount * 12, currency)}
            </span>{' '}
            a year
          </p>
        )}
        {allocated > 0 && (
          <p
            className="text-xs"
            style={{ color: amount > 0 && amount < allocated ? TEXT_TONES.near : undefined }}
          >
            Category budgets come to {formatMinor(allocated, currency)} a month
            {amount > 0 && amount < allocated
              ? `, ${formatMinor(allocated - amount, currency)} more than this total.`
              : '.'}
          </p>
        )}
      </MetalCard>
      <Button className="w-full" disabled={amount <= 0} onClick={() => void save()}>
        Save monthly total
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
