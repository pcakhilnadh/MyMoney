import { Page } from '@/components/Page'
import { useEffect, useState, type ReactNode } from 'react'
import { Camera } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Button,
  AutocompleteInput,
  CategoryCombobox,
  CurrencyInput,
  Field,
  Input,
  SectionTitle,
  SegmentedControl,
  Select,
} from '@/components/kit'
import { TransactionDatePicker } from '@/components/kit/TransactionDatePicker'
import { TransactionTimePicker } from '@/components/kit/TransactionTimePicker'
import {
  clockFromDate,
  splitTransactionTimestamp,
  toTransactionTimestamp,
  type ClockTime,
} from '@/lib/transaction-time'
import { ImageCapture } from '@/components/kit/ImageCapture'
import { db } from '@/db/db'
import { categoriesRepo, merchantsRepo, transactionsRepo } from '@/db/repos'
import type { Account, Transaction, TransactionType } from '@/db/types'
import { useAction, useGroups, useMe, useMembers } from '@/groups/hooks'
import { memberLabel } from '@/groups/types'
import { canHaveDirectTransactions } from '@/lib/accounts'
import {
  categoryTypeForTransaction,
  transferAccountRequirement,
  transferCategoryAccountError,
} from '@/lib/transaction-categories'
import { toMinor } from '@/lib/money'
import { suggestCategory } from '@/lib/category-suggestions'
import { currencySymbol } from '@/lib/currency'
import { useCurrency } from '@/money/CurrencyContext'
import { api } from '@/auth/api'
import { useAuth } from '@/auth/AuthContext'

const CONTEXTS = ['Personal', 'Group'] as const
const TRANSACTION_TYPES = ['Expense', 'Income', 'Transfer', 'Refund'] as const
const METHODS = {
  Equal: 'equal',
  'By Amount': 'exact_amount',
  'By %': 'percentage',
  Shares: 'shares',
} as const
const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const today = () => localDate(new Date())

/** What the fields are called for each type, here and in TransactionView. */
// eslint-disable-next-line react-refresh/only-export-components
export const accountLabel = (type: TransactionType) =>
  type === 'income' || type === 'refund' ? 'Received into' : 'Paid from'
// eslint-disable-next-line react-refresh/only-export-components
export const categoryFieldLabel = (type: TransactionType) =>
  type === 'refund' ? 'Expense category' : 'Category'

function MissingHint({ missing }: { missing: string[] }) {
  return (
    <p
      aria-live="polite"
      className={
        missing.length > 0
          ? 'text-center text-sm text-muted-foreground'
          : 'text-center text-sm text-primary'
      }
    >
      {missing.length > 0 ? `Still needed: ${missing.join(', ')}` : '✓ All set — ready to save'}
    </p>
  )
}

function GroupFields({
  groupId,
  setGroupId,
  accountSelected,
  categorySelected,
  amount,
  missing,
  onSubmit,
  busy,
  error,
}: {
  groupId: string
  setGroupId: (id: string) => void
  accountSelected: boolean
  categorySelected: boolean
  amount: number
  missing: string[]
  onSubmit: (
    method: string,
    splits: { user_id: string; value: number | null; paid_minor: number }[],
  ) => void
  busy: boolean
  error: string | null
}) {
  const { currency } = useCurrency()
  const groups = useGroups()
  const members = (useMembers(groupId).data ?? []).filter((m) => m.status === 'active' && m.user_id)
  const me = useMe().data
  const [method, setMethod] = useState<keyof typeof METHODS>('Equal')
  const [included, setIncluded] = useState<Record<string, boolean>>({})
  const [values, setValues] = useState<Record<string, string>>({})
  const [payer, setPayer] = useState('')

  const chosen = members.filter((m) => included[m.user_id as string] ?? true)
  const payerId = payer || me?.id || ''
  const groupSelected = !!groups?.some((group) => group.id === groupId)

  function submit() {
    onSubmit(
      METHODS[method],
      chosen.map((m) => {
        const uid = m.user_id as string
        const raw = values[uid] ?? ''
        const value =
          method === 'Equal' ? null : method === 'By Amount' ? toMinor(raw) : Number(raw) || 0
        return { user_id: uid, value, paid_minor: uid === payerId ? amount : 0 }
      }),
    )
  }

  return (
    <div className="space-y-3">
      {groups === undefined ? (
        <p className="text-sm text-muted-foreground">Loading groups…</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You don't have a group yet.{' '}
          <Link to="/money/groups" className="text-primary underline">
            Add a group
          </Link>
        </p>
      ) : (
        <Field label="Group" required>
          <Select
            aria-label="Group"
            value={groupId}
            onValueChange={setGroupId}
            placeholder="Select group…"
            options={[...groups]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((group) => ({ value: group.id, label: group.name }))}
          />
        </Field>
      )}
      {groupSelected && (
        <>
          <SegmentedControl
            options={Object.keys(METHODS) as (keyof typeof METHODS)[]}
            value={method}
            onChange={setMethod}
          />
          <label className="block space-y-1.5 label">
            Paid by
            <Select
              aria-label="Paid by"
              value={payerId}
              onValueChange={setPayer}
              className="mt-1 normal-case"
              options={members.map((member) => ({
                value: member.user_id as string,
                label: member.user_id === me?.id ? 'You' : memberLabel(member),
              }))}
            />
          </label>
          <div className="space-y-2">
            {members.map((m) => {
              const uid = m.user_id as string
              return (
                <div
                  key={m.id}
                  className="flex items-center gap-3 rounded-card bg-card p-3 shadow-sm"
                >
                  <input
                    type="checkbox"
                    aria-label={`Include ${memberLabel(m)}`}
                    checked={included[uid] ?? true}
                    onChange={(e) => setIncluded({ ...included, [uid]: e.target.checked })}
                  />
                  <span className="flex-1">{uid === me?.id ? 'You' : memberLabel(m)}</span>
                  {method !== 'Equal' && (
                    <Input
                      inputMode="decimal"
                      aria-label={`Value for ${memberLabel(m)}`}
                      placeholder={
                        method === 'By Amount'
                          ? currencySymbol(currency)
                          : method === 'By %'
                            ? '%'
                            : 'units'
                      }
                      value={values[uid] ?? ''}
                      onChange={(e) => setValues({ ...values, [uid]: e.target.value })}
                      className="w-20 px-3 py-2 text-right"
                    />
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <MissingHint missing={groupSelected ? missing : ['Group', ...missing]} />
      <Button
        className="h-12 w-full rounded-card"
        disabled={
          !groupSelected ||
          !accountSelected ||
          !categorySelected ||
          amount <= 0 ||
          chosen.length === 0 ||
          busy
        }
        onClick={submit}
      >
        Save and Split
      </Button>
    </div>
  )
}

export type TransactionValues = Pick<
  Transaction,
  | 'title'
  | 'amount_minor'
  | 'transaction_date'
  | 'transaction_type'
  | 'category_id'
  | 'account_id'
  | 'transfer_to_account_id'
  | 'merchant'
  | 'long_description'
>

/**
 * The one form for a transaction: empty to add one, or filled with the one in `edit`. The page that
 * edits decides what saving does. TransactionView shows the same fields in the same places, so that
 * editing starts where the eye already is. It never changes what wasn't touched, so it
 * - keeps the type: what was spent doesn't become income;
 * - keeps an account since closed, or a category since hidden, as a choice;
 * - picks no account by itself, and guesses no category from the title;
 * - can leave the category empty, and always shows the merchant.
 * It is for personal transactions only; one shared with a group can't be edited.
 */
export function TransactionEditor({
  edit,
}: {
  edit?: {
    transaction: Transaction
    onSave: (values: TransactionValues) => Promise<void>
    onCancel: () => void
    /** Before the form, as before the details. */
    notice?: ReactNode
  }
}) {
  const original = edit?.transaction
  const stamp = original && splitTransactionTimestamp(original.transaction_date)
  const { currency } = useCurrency()
  const { token } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const presetGroup = params.get('groupId') ?? ''
  const categories = useLiveQuery(() => db.categories.toArray(), [])
  const accounts = useLiveQuery(() => db.accounts.toArray(), [])
  const merchants = useLiveQuery(() => merchantsRepo.list(), []) ?? []
  const [context, setContext] = useState<(typeof CONTEXTS)[number]>(
    presetGroup ? 'Group' : 'Personal',
  )
  const [transactionType, setTransactionType] = useState<TransactionType>(
    original?.transaction_type ?? 'expense',
  )
  const [amount, setAmount] = useState(original?.amount_minor ?? 0)
  const [title, setTitle] = useState(original?.title ?? '')
  const [longDescription, setLongDescription] = useState(original?.long_description ?? '')
  const [merchant, setMerchant] = useState(original?.merchant ?? '')
  // Undefined is the one it had, until another is chosen.
  const [category, setCategory] = useState<string | null | undefined>(original ? undefined : null)
  // Whether the current category was guessed from the title or picked by the user.
  // Manual picks are never replaced by a later guess.
  const [categorySource, setCategorySource] = useState<'suggested' | 'manual' | null>(null)
  const [date, setDate] = useState(
    stamp?.date ?? original?.transaction_date.slice(0, 10) ?? today(),
  )
  // Shows the current time until the user changes it; an edited time is saved with 0 seconds.
  const [time, setTime] = useState<ClockTime>(() => stamp?.time ?? clockFromDate(new Date()))
  const [timeEdited, setTimeEdited] = useState(!!original)
  useEffect(() => {
    if (timeEdited) return
    const tick = window.setInterval(() => setTime(clockFromDate(new Date())), 15_000)
    return () => window.clearInterval(tick)
  }, [timeEdited])
  const [chosenAccountId, setAccountId] = useState(original?.account_id ?? '')
  const [transferToAccountId, setTransferToAccountId] = useState(
    original?.transfer_to_account_id ?? '',
  )
  const [transferAccountDirection, setTransferAccountDirection] = useState<'From' | 'To'>(
    original?.transfer_to_account_id && !original.account_id ? 'To' : 'From',
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [groupId, setGroupId] = useState(presetGroup)
  const post = useAction<object>('/money/transactions', [['gtx'], ['balances']])

  const isOriginal = ({ id }: Account) =>
    !!original && (id === original.account_id || id === original.transfer_to_account_id)
  const activeAccounts =
    accounts
      ?.filter((account) => account.status === 'active' || isOriginal(account))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })) ?? []
  const transactionAccounts = activeAccounts.filter(
    (account) => canHaveDirectTransactions(account.account_type) || isOriginal(account),
  )
  const accountOption = ({ id, name, status }: Account) => ({
    value: id,
    label: status === 'active' ? name : `${name} (inactive)`,
  })
  const accountId =
    chosenAccountId ||
    (transactionType !== 'transfer' && !original
      ? (transactionAccounts.find((account) => account.is_default)?.id ??
        (transactionAccounts.length === 1 ? transactionAccounts[0].id : ''))
      : '')
  const categoryType = categoryTypeForTransaction(transactionType)
  const visibleCategories =
    categories?.filter(
      (item) =>
        item.transaction_type === categoryType &&
        ((item.status === 'active' && !item.is_hidden) || item.id === original?.category_id),
    ) ?? []
  const selectedCategory = visibleCategories.find((item) =>
    category === undefined ? item.id === original?.category_id : item.name === category,
  )
  const categoryRequired = !original || transactionType === 'transfer'
  const transferRequirement =
    transactionType === 'transfer' && selectedCategory
      ? transferAccountRequirement(selectedCategory.name)
      : null
  const transferUsesSource =
    transferRequirement === 'both' ||
    transferRequirement === 'source' ||
    (transferRequirement === 'either' && transferAccountDirection === 'From')
  const transferUsesDestination =
    transferRequirement === 'both' ||
    transferRequirement === 'destination' ||
    (transferRequirement === 'either' && transferAccountDirection === 'To')
  const sourceAccountId =
    transactionType === 'transfer' ? (transferUsesSource ? accountId : null) : accountId
  const destinationAccountId = transferUsesDestination ? transferToAccountId : null
  const sourceAccount = activeAccounts.find((account) => account.id === sourceAccountId)
  const destinationAccount = activeAccounts.find((account) => account.id === destinationAccountId)
  const transferCategoryError =
    transactionType === 'transfer' && selectedCategory
      ? transferCategoryAccountError(selectedCategory.name, !!sourceAccount, !!destinationAccount)
      : null
  const transferAccountsValid =
    transferCategoryError === null &&
    (!sourceAccountId || !!sourceAccount) &&
    (!destinationAccountId || !!destinationAccount) &&
    (!sourceAccountId || sourceAccountId !== destinationAccountId)
  const valid = amount > 0 && title.trim().length > 0 && !!date
  const accountSelected =
    transactionType === 'transfer'
      ? !!selectedCategory && transferAccountsValid
      : transactionAccounts.some((account) => account.id === accountId)
  const missing = [
    !title.trim() && 'Title',
    amount <= 0 && 'Amount',
    !date && 'Date',
    categoryRequired && !selectedCategory && 'Category',
    !accountSelected && 'Account',
  ].filter((item): item is string => !!item)

  async function analyseBill(images: Blob[], signal: AbortSignal) {
    const encoded = await Promise.all(
      images.map(
        (image) =>
          new Promise<{ mime_type: string; data: string }>((resolve, reject) => {
            const reader = new FileReader()
            reader.onerror = () => reject(new Error('Could not read the bill photo.'))
            reader.onload = () => {
              if (typeof reader.result !== 'string') {
                reject(new Error('Could not read the bill photo.'))
                return
              }
              resolve({ mime_type: image.type, data: reader.result.split(',')[1] })
            }
            reader.readAsDataURL(image)
          }),
      ),
    )
    signal.throwIfAborted()
    const result = await api<{
      is_bill: boolean
      title: string | null
      total_amount: string | null
      bill_date: string | null
      merchant_name: string | null
      summary: string | null
      category: string | null
    }>('/money/ai/expense', token ?? '', {
      method: 'POST',
      body: JSON.stringify({
        images: encoded,
        categories: visibleCategories.map((item) => item.name),
      }),
      signal,
    })
    signal.throwIfAborted()
    if (!result.is_bill) throw new Error('This image is not a valid bill.')
    if (result.title !== null) setTitle(result.title)
    if (result.total_amount !== null) setAmount(toMinor(result.total_amount))
    if (result.bill_date !== null) setDate(result.bill_date)
    if (result.merchant_name !== null) setMerchant(result.merchant_name)
    if (result.summary !== null) setLongDescription(result.summary)
    if (
      result.category !== null &&
      visibleCategories.some((item) => item.name === result.category)
    ) {
      setCategory(result.category)
      setCategorySource('manual')
    }
  }

  async function createCategory(name: string) {
    const existing = categories?.find(
      (item) =>
        item.status === 'active' &&
        item.transaction_type === categoryType &&
        item.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
    // A hidden category with this name already exists: bring it back instead of duplicating it.
    if (existing) {
      if (existing.is_hidden) await categoriesRepo.update(existing.id, { is_hidden: false })
      return existing.name
    }
    await categoriesRepo.create({
      name,
      icon: 'tag',
      color: null,
      transaction_type: categoryType,
      is_system: false,
      is_hidden: false,
    })
    return name
  }

  async function savePersonal() {
    if (!accountSelected || !valid) return
    if (transactionType === 'transfer' && (!selectedCategory || transferCategoryError)) return
    if (edit) {
      setSaving(true)
      setSaveError(null)
      try {
        await edit.onSave({
          title: title.trim(),
          amount_minor: amount,
          transaction_date: toTransactionTimestamp(date, time, true),
          transaction_type: transactionType,
          category_id: selectedCategory?.id ?? null,
          account_id: sourceAccountId || null,
          transfer_to_account_id: destinationAccountId || null,
          merchant: merchant.trim() || null,
          long_description: longDescription.trim() || null,
        })
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : 'Unable to update transaction.')
        setSaving(false)
      }
      return
    }
    const savedMerchant =
      context === 'Personal' && transactionType === 'expense' ? merchant.trim() : ''
    if (savedMerchant) await merchantsRepo.ensure(savedMerchant)
    await transactionsRepo.create({
      account_id: sourceAccountId,
      transfer_to_account_id: transactionType === 'transfer' ? destinationAccountId : null,
      category_id: selectedCategory?.id ?? null,
      group_id: null,
      context: 'personal',
      transaction_type: transactionType,
      title: title.trim(),
      long_description: longDescription.trim() || null,
      merchant: savedMerchant || null,
      amount_minor: amount,
      currency,
      transaction_date: toTransactionTimestamp(date, time, timeEdited),
      notes: null,
      is_shared: false,
      split_method: null,
    })
    nav('/money/transactions')
  }

  function saveShared(method: string, splits: object[]) {
    if (!selectedCategory) return
    post.mutate(
      {
        client_id: crypto.randomUUID(),
        context: 'group',
        group_id: groupId,
        account_id: accountId,
        category_id: selectedCategory.id,
        transaction_type: 'expense',
        title: title.trim(),
        long_description: longDescription.trim() || null,
        merchant: merchant.trim() || null,
        amount_minor: amount,
        transaction_date: toTransactionTimestamp(date, time, timeEdited),
        split_method: method,
        splits,
      },
      { onSuccess: () => nav(`/money/groups/${groupId}`) },
    )
  }

  /**
   * Prefill the category from the title once the user leaves the title field.
   * It only runs while the category is empty or was itself suggested, so a
   * choice the user made in the dropdown always wins.
   */
  function applyCategorySuggestion() {
    if (original || transactionType === 'transfer') return
    if (categorySource === 'manual') return
    if (category && categorySource !== 'suggested') return
    const suggestion = suggestCategory(
      title,
      visibleCategories.map((item) => item.name),
    )
    if (suggestion) {
      setCategory(suggestion)
      setCategorySource('suggested')
    } else if (categorySource === 'suggested') {
      // The title no longer points anywhere: drop the stale guess.
      setCategory(null)
      setCategorySource(null)
    }
  }

  function changeType(nextType: TransactionType) {
    setTransactionType(nextType)
    setCategory(nextType === 'transfer' ? 'Self Transfer' : null)
    setCategorySource(null)
    setAccountId('')
    setTransferToAccountId('')
    setTransferAccountDirection('From')
    if (nextType !== 'expense') setContext('Personal')
  }

  const categoryLabel = categoryFieldLabel(transactionType)
  const typeLabel = TRANSACTION_TYPES.find((option) => option.toLowerCase() === transactionType)
  const categoryField = (
    <Field
      label={categoryLabel}
      required={categoryRequired}
      hint={
        visibleCategories.length === 0
          ? 'No categories yet. Type a name to add your first one.'
          : categorySource === 'suggested' && selectedCategory
            ? 'Suggested from the title — change it if you like.'
            : undefined
      }
    >
      <CategoryCombobox
        aria-label={categoryLabel}
        value={selectedCategory?.name ?? null}
        onChange={(nextCategory) => {
          setCategory(nextCategory)
          setCategorySource('manual')
          if (transactionType === 'transfer' && !original) {
            setAccountId('')
            setTransferToAccountId('')
            setTransferAccountDirection('From')
          }
        }}
        onCreate={createCategory}
        options={visibleCategories.map((item) => item.name)}
      />
    </Field>
  )

  return (
    <Page
      title={original ? `Edit ${transactionType}` : 'Add transaction'}
      subtitle={original ? undefined : 'Type it in, or scan a bill'}
      back={edit?.onCancel}
      actions={
        !original &&
        transactionType === 'expense' && (
          <ImageCapture
            title="Scan a bill"
            photoDescription="a bill photo"
            review={{
              dialogLabel: 'Review bill photo',
              title: 'Preview the Photo',
              firstImageLabel: 'Captured bill',
              imageLabel: (index) => `Bill photo ${index}`,
              notice: 'Images are about to sent to our AI for the Magic 🪄',
              progressLabel: 'Analysing your bill',
              errorMessage: 'Unable to analyse the bill.',
              actionLabel: 'Analyse with AI',
              onAnalyse: analyseBill,
            }}
            trigger={(open) => (
              <button
                type="button"
                onClick={open}
                aria-label="Scan a bill"
                title="Scan a bill"
                className="page-key"
              >
                <Camera aria-hidden="true" size={20} />
              </button>
            )}
          />
        )
      }
    >
      {original ? (
        edit.notice
      ) : (
        <>
          <SegmentedControl
            options={[...TRANSACTION_TYPES]}
            value={typeLabel!}
            onChange={(value) => changeType(value.toLowerCase() as TransactionType)}
          />
          <p className="text-xs text-muted-foreground">
            <span aria-hidden="true" className="text-destructive">
              *
            </span>{' '}
            Required
          </p>
        </>
      )}
      <Field label="Title" required>
        <Input
          autoFocus={!original}
          aria-required="true"
          placeholder="e.g., Lunch with team"
          maxLength={120}
          enterKeyHint="next"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={applyCategorySuggestion}
        />
      </Field>
      <CurrencyInput required value={amount} onChange={setAmount} />
      <TransactionDatePicker value={date} onChange={setDate} />
      <TransactionTimePicker
        value={time}
        onChange={(next) => {
          setTime(next)
          setTimeEdited(true)
        }}
      />
      {categoryField}
      {transactionType === 'transfer' ? (
        transferRequirement ? (
          <>
            {transferRequirement === 'either' && (
              <SegmentedControl
                options={['From', 'To']}
                value={transferAccountDirection}
                onChange={(direction) => {
                  setTransferAccountDirection(direction)
                  setAccountId('')
                  setTransferToAccountId('')
                }}
              />
            )}
            {transferUsesSource && (
              <Field label="From account" required>
                <Select
                  aria-label="From account"
                  alignItemWithTrigger={false}
                  value={accountId}
                  onValueChange={setAccountId}
                  placeholder="Select an account…"
                  className="text-base"
                  options={activeAccounts
                    .filter(
                      (account) =>
                        transferRequirement !== 'both' || account.id !== transferToAccountId,
                    )
                    .map(accountOption)}
                />
              </Field>
            )}
            {transferUsesDestination && (
              <Field label="To account" required>
                <Select
                  aria-label="To account"
                  alignItemWithTrigger={false}
                  value={transferToAccountId}
                  onValueChange={setTransferToAccountId}
                  placeholder="Select an account…"
                  className="text-base"
                  options={activeAccounts
                    .filter((account) => transferRequirement !== 'both' || account.id !== accountId)
                    .map(accountOption)}
                />
              </Field>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Choose a category to select the account direction.
          </p>
        )
      ) : (
        <Field label={accountLabel(transactionType)} required>
          {transactionAccounts.length > 0 ? (
            <Select
              alignItemWithTrigger={false}
              aria-label={accountLabel(transactionType)}
              value={accountId}
              onValueChange={setAccountId}
              placeholder="Select an account…"
              className="text-base"
              options={transactionAccounts.map(accountOption)}
            />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Add an account that supports transactions before creating a transaction.{' '}
              <Link to="/money/settings/accounts" className="text-primary underline">
                Add account
              </Link>
            </p>
          )}
        </Field>
      )}
      <SectionTitle>Optional details</SectionTitle>
      {(original || transactionType === 'expense') && (
        <Field label="Merchant" optional>
          <AutocompleteInput
            aria-label="Merchant"
            placeholder="Choose or enter a merchant"
            value={merchant}
            onChange={setMerchant}
            options={merchants.map((item) => item.name)}
          />
        </Field>
      )}
      <Field label="Long Description" optional>
        <textarea
          aria-label="Long Description"
          rows={4}
          maxLength={1000}
          placeholder="Add notes, items bought, or anything worth remembering"
          value={longDescription}
          onChange={(e) => setLongDescription(e.target.value)}
          className="field min-h-24 resize-y"
        />
      </Field>
      {!original && transactionType === 'expense' && (
        <div className="space-y-1.5">
          <span className="label">Transaction context</span>
          <SegmentedControl options={[...CONTEXTS]} value={context} onChange={setContext} />
        </div>
      )}
      {context === 'Personal' ? (
        <>
          {edit ? (
            <div className="page-answers space-y-2">
              {missing.length > 0 && <MissingHint missing={missing} />}
              {saveError && (
                <p role="alert" className="text-center text-sm text-destructive">
                  {saveError}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={saving}
                  onClick={edit.onCancel}
                >
                  Cancel
                </Button>
                <Button
                  className="flex-1"
                  disabled={missing.length > 0 || saving}
                  onClick={savePersonal}
                >
                  {saving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <MissingHint missing={missing} />
              <Button
                className="h-12 w-full rounded-card"
                disabled={missing.length > 0}
                onClick={savePersonal}
              >
                Save {typeLabel}
              </Button>
            </>
          )}
        </>
      ) : (
        <GroupFields
          key={context}
          groupId={groupId}
          setGroupId={setGroupId}
          accountSelected={accountSelected}
          categorySelected={!!selectedCategory}
          amount={valid ? amount : 0}
          missing={missing}
          onSubmit={saveShared}
          busy={post.isPending}
          error={post.error?.message ?? null}
        />
      )}
    </Page>
  )
}
