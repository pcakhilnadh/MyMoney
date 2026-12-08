import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Check, Pencil, X } from 'lucide-react'
import { AllocationInput } from '@/components/AllocationInput'
import { Button, Input, MetalBadge, MetalCard } from '@/components/kit'
import { useFreeUpBudget, useToggleHidden } from '@/components/useToggleHidden'
import { db } from '@/db/db'
import { budgetsRepo } from '@/db/repos'
import type { Budget, Category } from '@/db/types'
import { findBudgetFor, findTotalBudget, totalAllocated } from '@/lib/budget'
import { TEXT_TONES } from '@/lib/budget-tones'
import { categoryNameError, renameCategory, saveCategoryBudget } from '@/lib/hide-category'
import { formatShortMinor } from '@/lib/money'
import { useCurrency } from '@/money/CurrencyContext'
import { BackButton } from '@/nav/BackButton'

const sectionTitle = 'text-[11px] font-semibold tracking-[0.18em] text-white/60 uppercase'
const iconButton =
  'flex size-8 shrink-0 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-30'
const TYPE_LABEL = { expense: 'Expense', income: 'Income', transfer: 'Transfer' } as const

/** A category's allocation (monthly; once a monthly total exists), name and visibility. */
export default function CategoryEdit() {
  const { categoryId = '' } = useParams()
  const cats = useLiveQuery(() => db.categories.toArray(), [])
  const budgets = useLiveQuery(() => budgetsRepo.list(), [])
  // Back to the category page this was opened from (Budgets or Settings › Categories).
  const fallback = useLocation().pathname.replace(/\/edit$/, '')

  const category = cats?.find((c) => c.id === categoryId && c.status !== 'deleted')
  if (cats === undefined || budgets === undefined)
    return (
      <div className="space-y-4">
        <BackButton fallback={fallback} />
        <p className="text-muted-foreground">Loading category…</p>
      </div>
    )
  if (!category)
    return (
      <div className="space-y-4">
        <BackButton fallback="/money/budgets" />
        <p className="text-muted-foreground">Category not found.</p>
      </div>
    )

  const budget = findBudgetFor(budgets, category.id, category.name)
  const showAllocation = category.transaction_type === 'expense' && !category.is_hidden

  return (
    <div className="space-y-4">
      <BackButton fallback={fallback} />
      <header className="flex items-center gap-3">
        <MetalBadge label={category.name} />
        <div className="min-w-0">
          <h1 className="truncate text-xl leading-tight font-semibold tracking-tight">
            {category.name}
          </h1>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {[
              category.is_system ? 'Default' : 'Custom',
              TYPE_LABEL[category.transaction_type],
              category.is_hidden ? 'Hidden' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </header>

      {showAllocation && (
        <AllocationCard
          key={budget?.id ?? 'none'}
          category={category}
          budgets={budgets}
          budget={budget}
        />
      )}
      <DetailsCard category={category} categories={cats} budgets={budgets} />
    </div>
  )
}

function AllocationCard({
  category,
  budgets,
  budget,
}: {
  category: Category
  budgets: Budget[]
  budget: Budget | undefined
}) {
  const { currency } = useCurrency()
  const freeUp = useFreeUpBudget()
  const [amount, setAmount] = useState(budget?.amount_minor ?? 0)
  const money = (minor: number) => formatShortMinor(minor, currency)
  const total = findTotalBudget(budgets)

  if (!total)
    return (
      <MetalCard className="p-4">
        <section aria-label="Allocation" className="space-y-3">
          <h2 className={sectionTitle}>Allocation</h2>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.035] px-3 py-2.5">
            <div>
              <p className="text-[11px] text-muted-foreground">Monthly budget</p>
              <p className="text-lg font-semibold text-muted-foreground">Not set</p>
            </div>
            <Link
              to="/money/budgets/edit?total=1"
              className="gloss shrink-0 rounded-xl px-3 py-2 text-xs font-semibold text-primary-foreground"
            >
              Set monthly budget
            </Link>
          </div>
        </section>
      </MetalCard>
    )

  const othersTake = totalAllocated(budgets, budget?.id)
  const available = Math.max(total.amount_minor - othersTake, 0)
  const unallocated = total.amount_minor - othersTake - amount
  const saved = budget !== undefined && amount === budget.amount_minor

  return (
    <MetalCard className="p-4">
      <section aria-label="Allocation" className="space-y-4">
        <h2 className={sectionTitle}>Allocation</h2>
        <AllocationInput
          label="Monthly budget"
          totalLabel="monthly total"
          value={amount}
          onChange={setAmount}
          total={total.amount_minor}
          available={available}
          currency={currency}
        />
        <dl className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-white/[0.035] px-3 py-2.5">
            <dt className="text-[11px] text-muted-foreground">Yearly budget</dt>
            <dd className="money mt-0.5 text-base font-semibold">{money(amount * 12)}</dd>
          </div>
          <div className="rounded-xl bg-white/[0.035] px-3 py-2.5">
            <dt className="text-[11px] text-muted-foreground">
              {unallocated < 0 ? 'Over-allocated by' : 'Unallocated'}
            </dt>
            <dd
              className="money mt-0.5 text-base font-semibold"
              style={{ color: unallocated < 0 ? TEXT_TONES.over : undefined }}
            >
              {money(Math.abs(unallocated))}
            </dd>
          </div>
        </dl>
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={amount <= 0 || saved}
            onClick={() => void saveCategoryBudget(category, amount, budget, currency)}
          >
            {saved ? (
              <>
                <Check size={16} aria-hidden="true" />
                Saved
              </>
            ) : (
              'Save'
            )}
          </Button>
          {budget && (
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => void freeUp(category, budget)}
            >
              Free up
            </Button>
          )}
        </div>
      </section>
    </MetalCard>
  )
}

function DetailsCard({
  category,
  categories,
  budgets,
}: {
  category: Category
  categories: Category[]
  budgets: Budget[]
}) {
  const toggleHidden = useToggleHidden()
  const [draft, setDraft] = useState<string | null>(null)
  const nameError = draft === null ? null : categoryNameError(draft, category, categories)
  const changed = draft !== null && draft.trim() !== category.name

  async function saveName() {
    if (draft === null || nameError) return
    if (changed) await renameCategory(category, draft, budgets)
    setDraft(null)
  }

  return (
    <MetalCard className="p-4">
      <section aria-label="Details">
        <h2 className={sectionTitle}>Details</h2>
        <div className="mt-1 divide-y divide-white/8">
          <div className="py-3">
            {draft === null ? (
              <div className="flex items-center gap-3">
                <span className="w-16 shrink-0 text-xs text-muted-foreground">Name</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{category.name}</span>
                {!category.is_system && (
                  <button
                    type="button"
                    aria-label="Rename"
                    onClick={() => setDraft(category.name)}
                    className={iconButton}
                  >
                    <Pencil size={14} />
                  </button>
                )}
              </div>
            ) : (
              <form
                className="space-y-1.5"
                onSubmit={(e) => {
                  e.preventDefault()
                  void saveName()
                }}
              >
                <div className="flex items-center gap-2">
                  <Input
                    autoFocus
                    aria-label="Category name"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="!py-2"
                  />
                  <button
                    type="submit"
                    aria-label="Save name"
                    disabled={!!nameError}
                    className={iconButton}
                  >
                    <Check size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="Cancel rename"
                    onClick={() => setDraft(null)}
                    className={iconButton}
                  >
                    <X size={16} />
                  </button>
                </div>
                {changed && nameError && <p className="text-xs text-destructive">{nameError}</p>}
              </form>
            )}
          </div>
          <div className="flex items-center gap-3 py-3">
            <span className="w-16 shrink-0 text-xs text-muted-foreground">Visibility</span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {category.is_hidden ? 'Hidden' : 'Shown'}
            </span>
            <Switch
              label="Visible"
              checked={!category.is_hidden}
              onChange={() => void toggleHidden(category, budgets)}
            />
          </div>
        </div>
      </section>
    </MetalCard>
  )
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        checked ? 'bg-primary' : 'bg-white/15'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : ''
        }`}
      />
    </button>
  )
}
