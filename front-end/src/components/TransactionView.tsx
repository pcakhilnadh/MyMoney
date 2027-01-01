import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, Clock, Pencil } from 'lucide-react'
import { SectionTitle } from '@/components/kit'
import { Page } from '@/components/Page'
import {
  accountLabel,
  categoryFieldLabel,
  TransactionEditor,
  type TransactionValues,
} from '@/components/TransactionEditor'
import { TYPE_STYLE } from '@/components/TransactionList'
import { db } from '@/db/db'
import type { Transaction } from '@/db/types'
import { currencySymbol } from '@/lib/currency'
import { formatMinor } from '@/lib/money'
import { formatClock, splitTransactionTimestamp } from '@/lib/transaction-time'
import { useCurrency } from '@/money/CurrencyContext'

/**
 * The page of one transaction. Its pencil turns every field into one that can be changed, in place.
 * The same for the ledger and for suggestions in review. The page that uses it decides what saving does.
 */
export function TransactionView({
  transaction,
  back,
  onSave,
  editable = true,
  editLabel = 'Edit transaction',
  titleAction,
  notice,
  children,
}: {
  transaction: Transaction
  back: string
  onSave: (values: TransactionValues) => Promise<void>
  editable?: boolean
  editLabel?: string
  /** An icon button after the pencil. */
  titleAction?: ReactNode
  /** Before the details. */
  notice?: ReactNode
  /** After the details. */
  children?: ReactNode
}) {
  const { currency } = useCurrency()
  const [editing, setEditing] = useState(false)
  const categories = useLiveQuery(() => db.categories.toArray(), [])
  const accounts = useLiveQuery(() => db.accounts.toArray(), [])

  if (editing)
    return (
      <TransactionEditor
        edit={{
          transaction,
          notice,
          onSave: async (values) => {
            await onSave(values)
            setEditing(false)
          },
          onCancel: () => setEditing(false),
        }}
      />
    )

  const { title, merchant, long_description, notes } = transaction
  const type = transaction.transaction_type
  const kind = TYPE_STYLE[type]
  const symbol = currencySymbol(currency)
  const accountName = (id: string | null) => accounts?.find((account) => account.id === id)?.name
  const from = accountName(transaction.account_id)
  const to = accountName(transaction.transfer_to_account_id)
  const category = categories?.find(({ id }) => id === transaction.category_id)?.name
  const stamp = splitTransactionTimestamp(transaction.transaction_date)

  return (
    <Page
      title={kind.label}
      back={back}
      actions={
        (editable || titleAction) && (
          <>
            {editable && (
              <button
                type="button"
                aria-label={editLabel}
                title={editLabel}
                onClick={() => setEditing(true)}
                className="page-key"
              >
                <Pencil size={19} aria-hidden="true" />
              </button>
            )}
            {titleAction}
          </>
        )
      }
    >
      {notice}
      {/* The fields of TransactionEditor, in the same places. */}
      <dl className="space-y-4">
        <Still label="Title">{title}</Still>
        <Still label="Amount" className={`flex items-center gap-2 ${kind.color}`}>
          <span className="text-2xl font-semibold opacity-70">{symbol}</span>
          <span className="money text-3xl font-bold">
            {formatMinor(transaction.amount_minor, currency).replace(symbol, '')}
          </span>
        </Still>
        <Still label="Date" className="flex items-center gap-2">
          <CalendarDays size={18} aria-hidden="true" className="text-muted-foreground" />
          {stamp
            ? new Date(`${stamp.date}T12:00:00`).toLocaleDateString(undefined, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })
            : transaction.transaction_date.slice(0, 10)}
        </Still>
        <Still label="Time" hideLabel className="flex items-center gap-2">
          <Clock size={18} aria-hidden="true" className="text-muted-foreground" />
          {stamp ? formatClock(stamp.time) : '—'}
        </Still>
        <Still label={categoryFieldLabel(type)}>{category ?? 'Uncategorised'}</Still>
        {type === 'transfer' ? (
          <>
            {from && <Still label="From account">{from}</Still>}
            {to && <Still label="To account">{to}</Still>}
          </>
        ) : (
          <Still label={accountLabel(type)}>{from}</Still>
        )}
      </dl>
      <SectionTitle>Optional details</SectionTitle>
      <dl className="space-y-4">
        <Still label="Merchant">{merchant}</Still>
        <Still label="Long Description">{long_description}</Still>
        {notes && <Still label="Notes">{notes}</Still>}
      </dl>
      {children}
    </Page>
  )
}

/** A field of the form at rest: its value, in the same place and size. */
function Still({
  label,
  hideLabel = false,
  className = '',
  children,
}: {
  label: string
  /** For the field that has no label in the form either. */
  hideLabel?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div>
      <dt className={hideLabel ? 'sr-only' : undefined}>
        <span className="label">{label}</span>
      </dt>
      <dd className={`field field-still ${className}`}>
        {children || <span className="text-muted-foreground">Not added</span>}
      </dd>
    </div>
  )
}
