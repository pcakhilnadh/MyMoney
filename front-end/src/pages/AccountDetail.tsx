import { txDay } from '@/lib/transaction-time'
import { useState } from 'react'
import { useDialog } from '@/components/DialogProvider'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, Pencil, Trash2 } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis } from 'recharts'
import { BudgetBar } from '@/components/BudgetBar'
import { Button, CurrencyInput, Input, MetalBadge, MetalCard, Select } from '@/components/kit'
import { PeriodPager } from '@/components/PeriodPager'
import { Switch } from '@/components/Switch'
import { TransactionList } from '@/components/TransactionList'
import { accountsRepo, duePaymentsRepo, transactionsRepo } from '@/db/repos'
import type { Account, AccountType } from '@/db/types'
import { accountFlows, interestPaid, summarizeAccount } from '@/lib/accounts'
import { TEXT_TONES } from '@/lib/budget-tones'
import { formatMinor, formatShortMinor } from '@/lib/money'
import { formatMonth } from '@/lib/months'
import { currentMonth } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'
import { BackButton } from '@/nav/BackButton'

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  bank: 'Bank',
  cash: 'Bank',
  credit_card: 'Credit Card',
  debit_card: 'Credit Card',
  deposit: 'Deposit',
  wallet: 'Wallet',
  upi: 'Wallet',
  loan: 'Loan',
  loan_payable: 'Loan',
  liability: 'Liability (Money You Owe)',
  asset: 'Asset (Money Owed to You)',
  money_lent: 'Asset (Money Owed to You)',
  other: 'Other',
}
const TYPE_OPTIONS = [
  { value: 'bank', label: 'Bank' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'deposit', label: 'Deposit' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'loan', label: 'Loan' },
  { value: 'liability', label: 'Liability (Money You Owe)' },
  { value: 'asset', label: 'Asset (Money Owed to You)' },
  { value: 'other', label: 'Other' },
]
/** Older account types, shown and edited as the type they became. */
const CANONICAL_TYPE: Partial<Record<AccountType, AccountType>> = {
  cash: 'bank',
  upi: 'wallet',
  debit_card: 'wallet',
  loan_payable: 'loan',
  money_lent: 'asset',
}
const OWED_TYPES = new Set(['credit_card', 'loan', 'liability', 'loan_payable'])
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const IN_TONE = '#4fbf8f'
const OUT_TONE = '#d9797f'

const sectionTitle = 'text-[11px] font-semibold tracking-[0.18em] text-white/60 uppercase'
const raised =
  'bg-gradient-to-br from-[#2a3260] to-[#1a2147] shadow-[3px_3px_8px_rgba(0,0,0,0.5),-1px_-1px_4px_rgba(148,176,255,0.1),inset_0_1px_0_rgba(255,255,255,0.1)] transition-[transform,box-shadow] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
const tile = 'min-w-0 rounded-xl bg-white/[0.035] px-3 py-2.5'

const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/**
 * One payment account: its balance (and credit used), money in and out month by month, the
 * month's transactions, payments made, and its settings.
 * `?month=YYYY-MM` picks the month.
 */
export default function AccountDetail() {
  const { currency } = useCurrency()
  const { accountId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const account = useLiveQuery(() => accountsRepo.get(accountId), [accountId])
  const allTransactions = useLiveQuery(() => transactionsRepo.listByDate(), [])
  const payments = useLiveQuery(() => duePaymentsRepo.list(), []) ?? []
  const [editing, setEditing] = useState(false)

  const thisMonth = currentMonth()
  const thisYear = Number(thisMonth.slice(0, 4))
  const requestedMonth = params.get('month')
  const validMonth =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && requestedMonth <= thisMonth
      ? requestedMonth
      : null
  const requestedYear = Number(params.get('year'))
  const year =
    Number.isInteger(requestedYear) && requestedYear > 1999 && requestedYear <= thisYear
      ? requestedYear
      : validMonth
        ? Number(validMonth.slice(0, 4))
        : thisYear
  // The month picked; null for the whole year. By default this month, or the whole of a past year.
  const month: string | null =
    requestedMonth === 'all'
      ? null
      : validMonth?.startsWith(`${year}-`)
        ? validMonth
        : year === thisYear
          ? thisMonth
          : null

  if (account === undefined || allTransactions === undefined)
    return (
      <div className="space-y-4">
        <BackButton fallback="/money/settings/accounts" />
        <p className="text-muted-foreground">Loading account…</p>
      </div>
    )

  if (!account)
    return (
      <div className="space-y-4">
        <BackButton fallback="/money/settings/accounts" />
        <p className="text-muted-foreground">Account not found.</p>
      </div>
    )

  const money = (minor: number) => formatMinor(minor, currency)
  const short = (minor: number) => formatShortMinor(minor, currency)
  const transactions = allTransactions.filter(
    (t) => t.account_id === accountId || t.transfer_to_account_id === accountId,
  )
  const isActive = account.status === 'active'
  const owed = OWED_TYPES.has(account.account_type)
  const balance = summarizeAccount(account, allTransactions).balance
  const balanceLabel = owed
    ? 'Amount owed'
    : account.account_type === 'asset' || account.account_type === 'money_lent'
      ? 'Owed to you'
      : 'Current balance'
  const limit = account.account_type === 'credit_card' ? account.credit_limit : null
  const isLoan = account.account_type === 'loan' || account.account_type === 'loan_payable'
  const accountPayments = payments
    .filter((p) => p.status !== 'deleted' && p.account_id === accountId)
    .sort((a, b) => b.paid_on.localeCompare(a.paid_on))

  const yearFlows = accountFlows(accountId, transactions, String(year))
  const monthFlows = month ? accountFlows(accountId, transactions, month) : null
  // The year up to the picked month (the whole year when none is picked).
  const monthIndex = month ? Number(month.slice(5, 7)) - 1 : 11
  const months = MONTHS.map((name, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`
    return { key, name, i, ...accountFlows(accountId, transactions, key) }
  })
  const toDate = months
    .slice(0, monthIndex + 1)
    .reduce((sum, m) => ({ in: sum.in + m.in, out: sum.out + m.out }), { in: 0, out: 0 })
  const counted = year === thisYear ? Number(thisMonth.slice(5, 7)) : 12
  const shown = transactions.filter((t) => txDay(t.transaction_date).startsWith(month ?? String(year)))
  const signed = (minor: number) =>
    `${minor > 0 ? '+' : minor < 0 ? '−' : ''}${short(Math.abs(minor))}`

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next))
      if (value === null) merged.delete(key)
      else merged.set(key, value)
    setParams(merged, { replace: true })
  }
  // Tapping the picked month again shows the whole year.
  const pick = (key: string) => update({ year: String(year), month: key === month ? 'all' : key })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <BackButton fallback="/money/settings/accounts" />
        {!editing && (
          <button
            type="button"
            aria-label={`Edit ${account.name}`}
            onClick={() => setEditing(true)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${raised}`}
          >
            <Pencil size={12} aria-hidden="true" />
            Edit account
          </button>
        )}
      </div>
      <header className="flex items-center gap-3">
        <MetalBadge label={account.name} />
        <div className="min-w-0">
          <h1 className="truncate text-xl leading-tight font-semibold tracking-tight">
            {account.name}
          </h1>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {[
              ACCOUNT_TYPE_LABELS[account.account_type] ?? 'Other',
              account.is_default ? 'Default' : null,
              isActive ? null : 'Inactive',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </header>

      {editing ? (
        <EditAccount account={account} onDone={() => setEditing(false)} />
      ) : (
        <MetalCard className="p-4">
          <section aria-label="Balance" className="space-y-3">
            <div>
              <p className="text-[11px] text-muted-foreground">{balanceLabel}</p>
              <p
                className="money text-3xl font-bold tracking-tight"
                style={{ color: !owed && balance < 0 ? TEXT_TONES.over : undefined }}
              >
                {money(balance)}
              </p>
            </div>
            {limit != null && limit > 0 && (
              <div className="space-y-1.5">
                <BudgetBar spent={Math.max(balance, 0)} limit={limit} label="Credit used" />
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>
                    <span className="money font-semibold text-foreground">
                      {money(limit - balance)}
                    </span>{' '}
                    available
                  </span>
                  <span className="money">
                    {Math.round((Math.max(balance, 0) / limit) * 100)}% of {short(limit)}
                  </span>
                </div>
              </div>
            )}
            {(account.payment_due_day != null || isLoan) && (
              <div className="flex flex-wrap gap-1.5">
                {account.payment_due_day != null && (
                  <span className="flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium">
                    <CalendarClock size={12} aria-hidden="true" className="text-white/60" />
                    Due on the {ordinal(account.payment_due_day)}
                  </span>
                )}
                {isLoan && (
                  <span className="money rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium">
                    Interest paid {money(interestPaid(account.id, payments))}
                  </span>
                )}
              </div>
            )}
          </section>
        </MetalCard>
      )}

      {/* One card for the year: the switcher at the top drives everything inside it. */}
      <MetalCard className="p-4">
        <div className="space-y-5">
          <PeriodPager
            label={String(year)}
            unit="year"
            onPrev={() => update({ year: String(year - 1), month: null })}
            onNext={() => update({ year: String(year + 1), month: null })}
            canNext={year < thisYear}
          />

          <section aria-label="Overview" className="space-y-3">
            <h2 className={sectionTitle}>
              Overview · {month ? `${formatMonth(month, 'short')} ${year}` : year}
            </h2>
            <dl className="grid grid-cols-2 gap-2.5">
              {/* Always shown (NA with no month picked), so the card keeps its shape. */}
              <Flow
                label={`In, ${month ? formatMonth(month, 'short') : 'month'}`}
                value={monthFlows ? short(monthFlows.in) : 'NA'}
                tone={monthFlows ? IN_TONE : undefined}
              />
              <Flow
                label={`Out, ${month ? formatMonth(month, 'short') : 'month'}`}
                value={monthFlows ? short(monthFlows.out) : 'NA'}
                tone={monthFlows ? TEXT_TONES.over : undefined}
                note={`Net ${monthFlows ? signed(monthFlows.in - monthFlows.out) : 'NA'}`}
              />
              <Flow
                label={
                  month && monthIndex < 11 && month !== thisMonth
                    ? `In, ${year} by ${formatMonth(month, 'short')}`
                    : `In, ${year}`
                }
                value={short(month ? toDate.in : yearFlows.in)}
                tone={IN_TONE}
              />
              <Flow
                label={
                  month && monthIndex < 11 && month !== thisMonth
                    ? `Out, ${year} by ${formatMonth(month, 'short')}`
                    : `Out, ${year}`
                }
                value={short(month ? toDate.out : yearFlows.out)}
                tone={TEXT_TONES.over}
                note={`Net ${signed(month ? toDate.in - toDate.out : yearFlows.in - yearFlows.out)}`}
              />
            </dl>
          </section>

          <section aria-label="Month by month" className="space-y-3 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between">
              <h2 className={sectionTitle}>Month by month</h2>
              <p className="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-sm"
                    style={{ background: IN_TONE }}
                  />
                  In
                </span>
                <span className="flex items-center gap-1">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-sm"
                    style={{ background: OUT_TONE }}
                  />
                  Out
                </span>
              </p>
            </div>
            <div
              role="img"
              aria-label={`${account.name} money in and out by month in ${year}`}
              className="[&_.recharts-surface]:outline-none"
            >
              <ResponsiveContainer width="100%" height={140}>
                <BarChart
                  data={months}
                  barGap={1}
                  margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
                >
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    tick={{ fill: '#8e8ea0', fontSize: 10 }}
                    tickFormatter={(v: string) => v.slice(0, 1)}
                  />
                  {(['in', 'out'] as const).map((key) => (
                    <Bar
                      key={key}
                      dataKey={key}
                      maxBarSize={8}
                      radius={[2, 2, 0, 0]}
                      cursor="pointer"
                      onClick={(entry: { payload?: { key: string; i: number } }) =>
                        entry.payload && entry.payload.i < counted && pick(entry.payload.key)
                      }
                    >
                      {months.map((m) => (
                        <Cell
                          key={m.key}
                          fill={key === 'in' ? IN_TONE : OUT_TONE}
                          fillOpacity={!month || m.key === month ? 1 : 0.4}
                        />
                      ))}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div role="group" aria-label="Months" className="grid grid-cols-4 gap-1.5">
              {months.map((m) => {
                const isSelected = m.key === month
                const net = m.in - m.out
                return (
                  <button
                    key={m.key}
                    type="button"
                    disabled={m.i >= counted}
                    aria-pressed={isSelected}
                    aria-label={`${formatMonth(m.key)}: ${short(m.in)} in, ${short(m.out)} out`}
                    onClick={() => pick(m.key)}
                    className={`rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35 ${
                      isSelected
                        ? 'bg-primary/20 ring-1 ring-primary/60'
                        : 'bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="block text-[10px] text-muted-foreground">{m.name}</span>
                    <span
                      className="money block truncate text-xs font-semibold"
                      style={{ color: net < 0 ? TEXT_TONES.over : net > 0 ? IN_TONE : undefined }}
                    >
                      {m.i < counted ? signed(net) : '—'}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <section aria-label="Transactions" className="space-y-3 border-t border-white/10 pt-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={sectionTitle}>{month ? formatMonth(month) : year}</h2>
              <p className="text-xs text-muted-foreground">
                {shown.length} transaction{shown.length === 1 ? '' : 's'}
              </p>
            </div>
            {shown.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No transactions in {month ? formatMonth(month) : year}.
              </p>
            ) : (
              <TransactionList transactions={shown} />
            )}
          </section>
        </div>
      </MetalCard>

      {accountPayments.length > 0 && (
        <MetalCard className="p-4">
          <section aria-label="Payments made">
            <h2 className={sectionTitle}>
              Payments made{' '}
              <span className="font-medium text-white/35">{accountPayments.length}</span>
            </h2>
            <ul className="mt-1 divide-y divide-white/8">
              {accountPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">
                      {new Date(`${p.paid_on}T12:00:00`).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Due{' '}
                      {new Date(`${p.due_date}T12:00:00`).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="money text-sm font-semibold">{money(p.amount_minor)}</p>
                    {p.interest_minor > 0 && (
                      <p className="money text-[11px] text-muted-foreground">
                        {money(p.interest_minor)} interest
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </MetalCard>
      )}
    </div>
  )
}

/**
 * Everything about the account: name, type, opening balance, (cards and loans) limit and due
 * day, whether it's the default and whether it's active; and deleting it.
 */
function EditAccount({ account, onDone }: { account: Account; onDone: () => void }) {
  const { currency } = useCurrency()
  const { confirm } = useDialog()
  const navigate = useNavigate()
  const [active, setActive] = useState(account.status === 'active')
  const [isDefault, setIsDefault] = useState(account.is_default)
  const [name, setName] = useState(account.name)
  const [type, setType] = useState<AccountType>(
    CANONICAL_TYPE[account.account_type] ?? account.account_type,
  )
  const [opening, setOpening] = useState(account.opening_balance)
  const [limit, setLimit] = useState(account.credit_limit ?? 0)
  const [dueDay, setDueDay] = useState(
    account.payment_due_day == null ? '' : String(account.payment_due_day),
  )
  const [saveError, setSaveError] = useState('')
  const isCreditCard = type === 'credit_card'
  const hasDueDay = isCreditCard || type === 'loan'

  async function save() {
    if (!name.trim()) return
    if (
      account.status === 'active' &&
      !active &&
      !(await confirm({
        title: `Make ${account.name} inactive?`,
        message:
          'It will no longer appear in transaction account selectors, but its history will remain.',
        confirmLabel: 'Make inactive',
      }))
    )
      return
    const day = Number(dueDay)
    try {
      await accountsRepo.update(account.id, {
        name: name.trim(),
        account_type: type,
        currency,
        opening_balance: opening,
        credit_limit: isCreditCard && limit > 0 ? limit : null,
        payment_due_day: hasDueDay && Number.isInteger(day) && day >= 1 && day <= 31 ? day : null,
        status: active ? 'active' : 'archived',
        is_default: active && isDefault,
      })
    } catch (error) {
      console.error('Unable to save account', error)
      setSaveError('Unable to save account. Please try again.')
      return
    }
    onDone()
  }

  async function remove() {
    const confirmed = await confirm({
      title: `Delete ${account.name}?`,
      message: 'Its transactions will remain in your history.',
      confirmLabel: 'Delete account',
      tone: 'destructive',
    })
    if (!confirmed) return
    await accountsRepo.remove(account.id)
    navigate('/money/settings/accounts', { replace: true })
  }

  return (
    <MetalCard className="p-4">
      <section aria-label="Edit account" className="space-y-4">
        <h2 className={sectionTitle}>Edit account</h2>
        <label className="block space-y-1.5">
          <span className="label">Account name</span>
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="block space-y-1.5">
          <span className="label">Account type</span>
          <Select
            aria-label="Account type"
            value={type}
            onValueChange={(value) => setType(value as AccountType)}
            options={TYPE_OPTIONS}
          />
        </label>
        <CurrencyInput value={opening} onChange={setOpening} label="Opening balance" />
        {isCreditCard && (
          <CurrencyInput value={limit} onChange={setLimit} label="Credit limit (optional)" />
        )}
        {hasDueDay && (
          <label className="block space-y-1.5">
            <span className="label">Payment due day (optional)</span>
            <Input
              type="number"
              value={dueDay}
              onChange={(event) => setDueDay(event.target.value)}
              min="1"
              max="31"
              placeholder="1-31"
            />
          </label>
        )}
        <div className="divide-y divide-white/8 border-y border-white/8">
          <div className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1 text-sm font-medium">Set as default account</span>
            <Switch
              label="Set as default account"
              checked={active && isDefault}
              disabled={!active}
              onChange={() => setIsDefault(!isDefault)}
            />
          </div>
          <div className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1 text-sm font-medium">Active</span>
            <Switch label="Active" checked={active} onChange={() => setActive(!active)} />
          </div>
        </div>
        {saveError && (
          <p role="alert" className="text-sm text-destructive">
            {saveError}
          </p>
        )}
        <div className="flex gap-2">
          <Button className="flex-1" disabled={!name.trim()} onClick={() => void save()}>
            Save Account
          </Button>
          <Button variant="outline" className="flex-1" onClick={onDone}>
            Cancel
          </Button>
        </div>
        <button
          type="button"
          aria-label={`Delete ${account.name}`}
          onClick={() => void remove()}
          className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Trash2 size={15} aria-hidden="true" />
          Delete account
        </button>
      </section>
    </MetalCard>
  )
}

/** One overview figure: money in or out, with an optional note (net) underneath. */
function Flow({
  label,
  value,
  tone,
  note,
}: {
  label: string
  value: string
  /** Omit for a muted value (NA). */
  tone?: string
  note?: string
}) {
  return (
    <div className={tile}>
      <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd
        className="money mt-0.5 truncate text-lg leading-tight font-semibold"
        style={{ color: tone ?? 'var(--muted-foreground)' }}
      >
        {value}
      </dd>
      {note && <dd className="money mt-1 truncate text-[11px] text-muted-foreground">{note}</dd>}
    </div>
  )
}
