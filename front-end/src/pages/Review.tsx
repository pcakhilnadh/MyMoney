import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronRight, TriangleAlert, X } from 'lucide-react'
import { TYPE_STYLE } from '@/components/TransactionList'
import { Button, PageHeader } from '@/components/kit'
import type { Suggestion } from '@/db/types'
import type { CurrencyCode } from '@/lib/currency'
import { formatMinor } from '@/lib/money'
import { txDay } from '@/lib/transaction-time'
import { useCurrency } from '@/money/CurrencyContext'
import { BackButton } from '@/nav/BackButton'
import { useSuggestions } from '@/review/api'
import { listChanges } from '@/review/changes'
import { confirmAll, isReady } from '@/review/store'

const shown = (suggestion: Suggestion) => (suggestion.proposed ?? suggestion.current)!

/** The line below the title: what to look out for, or else what the user would agree to. */
function about(suggestion: Suggestion, currency: CurrencyCode): { text: string; warn?: boolean } {
  const { action, current, proposed, outdated, problem, possible_duplicate } = suggestion
  if (outdated) return { text: 'Outdated, can’t be applied', warn: true }
  if (problem) return { text: 'Couldn’t be saved', warn: true }
  if (possible_duplicate) return { text: 'Possible duplicate', warn: true }
  if (action === 'delete') return { text: 'Deletes this transaction', warn: true }
  if (action === 'edit') {
    const labels = listChanges(current!, proposed!, currency).map((change) => change.label)
    return { text: `Changes ${labels.join(', ').toLowerCase()}` }
  }
  const { category, account, transfer_to_account } = proposed!
  const accounts = [account, transfer_to_account].filter(Boolean).join(' → ')
  return { text: [category, accounts].filter(Boolean).join(' · ') }
}

/** What AI assistants suggested. Nothing here counts until confirmed, one by one or together. */
export default function Review() {
  const { currency } = useCurrency()
  const data = useSuggestions()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')

  const waiting = [...(data ?? [])].sort(
    (a, b) => Date.parse(shown(b).transaction_date) - Date.parse(shown(a).transaction_date),
  )
  const ready = waiting.filter(isReady)
  const left = waiting.length - ready.length
  const days = new Map<string, Suggestion[]>()
  for (const suggestion of waiting) {
    const day = txDay(shown(suggestion).transaction_date)
    days.set(day, [...(days.get(day) ?? []), suggestion])
  }
  const sources = new Set(waiting.map((suggestion) => suggestion.source))
  const who = sources.size === 1 ? [...sources][0] : 'your AI assistants'

  async function confirm(suggestions: Suggestion[]) {
    setBusy(true)
    const done = await confirmAll(suggestions, currency)
    const missed = suggestions.length - done
    setResult(
      [done && `${done} confirmed.`, missed && `${missed} left to check.`]
        .filter(Boolean)
        .join(' '),
    )
    setAsking(false)
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <BackButton fallback="/money/transactions" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <PageHeader title="Review" />
          {waiting.length > 0 && (
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {asking
                ? `Add ${ready.length} to your ledger?${left ? ` ${left} to check ${left === 1 ? 'stays' : 'stay'} here.` : ''}`
                : `${waiting.length} from ${who}. Not counted yet.`}
            </p>
          )}
        </div>
        {asking ? (
          <div role="group" aria-label="Add all" className="flex shrink-0 gap-2">
            <button
              type="button"
              autoFocus
              aria-label="Cancel"
              disabled={busy}
              onClick={() => setAsking(false)}
              className="review-answer"
            >
              <X size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Confirm all ${ready.length}`}
              disabled={busy || ready.length === 0}
              onClick={() => void confirm(ready)}
              className="review-answer review-answer-yes"
            >
              <Check size={20} strokeWidth={2.6} aria-hidden="true" />
            </button>
          </div>
        ) : (
          ready.length > 1 && (
            <Button
              className="h-11 shrink-0 px-5"
              disabled={busy}
              onClick={() => {
                setResult('')
                setAsking(true)
              }}
            >
              Add all
            </Button>
          )
        )}
      </div>
      {result && (
        <p role="status" className="rounded-xl bg-white/[0.06] px-3 py-2 text-sm">
          {result}
        </p>
      )}
      {[...days].map(([day, suggestions]) => (
        <section key={day} className="space-y-1.5">
          <h2 className="label px-1">
            {new Date(day + 'T12:00:00').toLocaleDateString('en-IN', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}
          </h2>
          <ul className="surface divide-y divide-border/60 overflow-hidden rounded-2xl">
            {suggestions.map((suggestion) => (
              <Row
                key={suggestion.id}
                suggestion={suggestion}
                currency={currency}
                busy={busy}
                onConfirm={() => void confirm([suggestion])}
              />
            ))}
          </ul>
        </section>
      ))}
      {data?.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
          <span
            aria-hidden="true"
            className="grid size-14 place-items-center rounded-full bg-positive/10 text-positive"
          >
            <Check size={26} />
          </span>
          <p>Nothing to review.</p>
        </div>
      )}
    </div>
  )
}

/** Opens the suggestion. One with nothing to check can be confirmed right here. */
function Row({
  suggestion,
  currency,
  busy,
  onConfirm,
}: {
  suggestion: Suggestion
  currency: CurrencyCode
  busy: boolean
  onConfirm: () => void
}) {
  const navigate = useNavigate()
  const { title, amount_minor, transaction_type } = shown(suggestion)
  const { label, Icon, color, surface, prefix } = TYPE_STYLE[transaction_type]
  const { text, warn } = about(suggestion, currency)
  const amount = formatMinor(amount_minor, currency)
  const ready = isReady(suggestion)
  return (
    <li className="flex items-center">
      <button
        type="button"
        // Back from the suggestion lands on this row.
        data-return-id={suggestion.id}
        aria-label={`${label}: ${title}, ${amount}. ${text}`}
        onClick={() => navigate(`/money/review/${suggestion.id}`)}
        className={`flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pl-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none focus-visible:ring-inset ${ready ? '' : 'pr-3'}`}
      >
        <span
          aria-hidden="true"
          className={`grid size-9 shrink-0 place-items-center rounded-full ${surface} ${color}`}
        >
          <Icon size={18} strokeWidth={2.2} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-snug font-medium break-words">{title}</span>
          <span
            className={`mt-0.5 flex items-center gap-1 text-xs ${warn ? 'text-[#f5c67f]' : 'text-muted-foreground'}`}
          >
            {warn && <TriangleAlert size={12} aria-hidden="true" className="shrink-0" />}
            <span className="min-w-0 truncate">{text}</span>
          </span>
        </span>
        <span className={`money shrink-0 text-sm font-semibold ${color}`}>
          {prefix}
          {amount}
        </span>
        {!ready && (
          <span
            aria-hidden="true"
            className="grid w-9 shrink-0 place-items-center text-muted-foreground"
          >
            <ChevronRight size={18} />
          </span>
        )}
      </button>
      {ready && (
        <button
          type="button"
          aria-label={`Confirm ${title}`}
          disabled={busy}
          onClick={onConfirm}
          className="grid h-16 w-15 shrink-0 place-items-center disabled:opacity-50"
        >
          <span className="grid size-9 place-items-center rounded-full bg-primary/15 text-primary">
            <Check size={18} strokeWidth={2.6} aria-hidden="true" />
          </span>
        </button>
      )}
    </li>
  )
}
