import { Plus } from 'lucide-react'
import { Page } from '@/components/Page'
import { useState } from 'react'
import { useDialog } from '@/components/DialogProvider'
import { useLiveQuery } from 'dexie-react-hooks'
import { Eye, EyeOff, Trash2 } from 'lucide-react'
import { Button, Input, ListItem, SegmentedControl } from '@/components/kit'
import { useToggleHidden } from '@/components/useToggleHidden'
import { budgetsRepo, categoriesRepo } from '@/db/repos'
import type { CategoryType } from '@/db/types'
import { findCategoryBudget } from '@/lib/hide-category'
import { formatShortMinor } from '@/lib/money'
import { useCurrency } from '@/money/CurrencyContext'

const CATEGORY_TYPES: { value: CategoryType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
]

export default function SettingsCategories() {
  const { confirm, notify } = useDialog()
  const { currency } = useCurrency()
  const toggleHidden = useToggleHidden()
  const categories = useLiveQuery(() => categoriesRepo.list(), []) ?? []
  const budgets = useLiveQuery(() => budgetsRepo.list(), []) ?? []
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState<CategoryType>('expense')

  async function add() {
    await categoriesRepo.create({
      name: name.trim(),
      icon: 'tag',
      color: null,
      transaction_type: type,
      is_system: false,
      is_hidden: false,
    })
    setName('')
    setShowForm(false)
  }

  async function deleteCategory(id: string, categoryName: string) {
    const confirmed = await confirm({
      title: `Delete ${categoryName}?`,
      message: 'This also deletes all of its transactions and budgets. It cannot be undone.',
      confirmLabel: 'Delete category',
      tone: 'destructive',
    })
    if (!confirmed) return

    try {
      await categoriesRepo.removeWithTransactions(id)
    } catch (error) {
      console.error(`Unable to delete category "${categoryName}"`, error)
      await notify({
        title: 'Could not delete category',
        message: `Unable to delete "${categoryName}". Please try again.`,
      })
    }
  }

  const shown = categories
    .filter((category) => category.transaction_type === type)
    .sort((a, b) => a.name.localeCompare(b.name))
  const duplicateName = shown.some(
    (category) => category.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  )

  return (
    <Page
      title={showForm ? 'New category' : 'Categories'}
      subtitle="What your money goes to"
      back={
        showForm
          ? () => {
              setName('')
              setShowForm(false)
            }
          : '/money/settings'
      }
      actions={
        !showForm && (
          <button
            type="button"
            aria-label="Add category"
            className="page-main"
            onClick={() => setShowForm(true)}
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Add
          </button>
        )
      }
    >
      <SegmentedControl
        options={CATEGORY_TYPES.map((item) => item.label)}
        value={CATEGORY_TYPES.find((item) => item.value === type)!.label}
        onChange={(label) => {
          setType(CATEGORY_TYPES.find((item) => item.label === label)!.value)
          setName('')
        }}
      />
      <p className="text-sm text-muted-foreground">
        {type === 'expense'
          ? 'Default categories cannot be deleted. Deleting a custom category also deletes its transactions and budgets.'
          : 'Refunds use expense categories. Default categories cannot be deleted. Deleting a custom category also deletes its transactions and budgets.'}
      </p>
      {showForm ? (
        <>
          <div className="surface flex gap-2 rounded-card p-4">
            <Input
              placeholder={`New ${type} category`}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button disabled={!name.trim() || duplicateName} onClick={() => void add()}>
              Add
            </Button>
          </div>
          {duplicateName && (
            <p className="text-sm text-destructive">A category with this name already exists.</p>
          )}
        </>
      ) : (
        <>
          {shown.map((category) => {
            const isExpense = category.transaction_type === 'expense'
            const budget = isExpense ? findCategoryBudget(budgets, category) : undefined
            const subtitle = [
              category.is_system ? 'Default' : 'Custom',
              category.is_hidden ? 'Hidden' : null,
              budget ? `${formatShortMinor(budget.amount_minor, currency)}/mo` : null,
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <ListItem
                key={category.id}
                title={category.name}
                subtitle={subtitle}
                to={`/money/categories/${category.id}`}
                trailing={
                  <span className="flex items-center gap-4">
                    <button
                      aria-label={`${category.is_hidden ? 'Show' : 'Hide'} ${category.name}`}
                      onClick={() => void toggleHidden(category, budgets)}
                    >
                      {category.is_hidden ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                    {!category.is_system && (
                      <button
                        aria-label={`Delete ${category.name}`}
                        onClick={() => void deleteCategory(category.id, category.name)}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </span>
                }
              />
            )
          })}
        </>
      )}
    </Page>
  )
}
