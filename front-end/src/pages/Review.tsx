import { TransactionList } from '@/components/TransactionList'
import { PageHeader } from '@/components/kit'
import { BackButton } from '@/nav/BackButton'
import { asTransaction, useSuggestions, type Suggestion } from '@/review/api'

const TAGS = { add: 'New', edit: 'Change', delete: 'Delete' }

function tagOf({ action, possible_duplicate, outdated }: Suggestion) {
  const warning = outdated ? 'Outdated' : possible_duplicate ? 'Duplicate?' : null
  const color = warning
    ? 'bg-[#f5ae4b]/15 text-[#f5c67f]'
    : action === 'delete'
      ? 'bg-destructive/15 text-destructive'
      : 'bg-primary/15 text-primary'
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${color}`}>
      {warning ?? TAGS[action]}
    </span>
  )
}

/** What AI assistants suggested, as a ledger of its own. Nothing here counts until confirmed. */
export default function Review() {
  const { data, isError } = useSuggestions()
  const byId = new Map(data?.map((suggestion) => [suggestion.id, suggestion]))
  const transactions = (data ?? [])
    .map(asTransaction)
    .sort((a, b) => Date.parse(b.transaction_date) - Date.parse(a.transaction_date))
  return (
    <div className="space-y-4">
      <BackButton fallback="/money/transactions" />
      <div>
        <PageHeader
          title="Review"
          subtitle="Suggestions from your AI assistant. They count only after you confirm them."
        />
      </div>
      {transactions.length > 0 && (
        <TransactionList
          transactions={transactions}
          linkTo={({ id }) => `/money/review/${id}`}
          tagFor={({ id }) => tagOf(byId.get(id)!)}
          showTotals={false}
        />
      )}
      {data?.length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">Nothing to review.</p>
      )}
      {!data && (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {isError || !navigator.onLine
            ? 'Connect to the internet to see your suggestions.'
            : 'Loading…'}
        </p>
      )}
    </div>
  )
}
