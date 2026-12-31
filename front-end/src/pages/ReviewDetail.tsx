import { TYPE_STYLE } from '@/components/TransactionList'
import { Page } from '@/components/Page'
import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { Check, Sparkles, TriangleAlert, X } from 'lucide-react'
import { TransactionView } from '@/components/TransactionView'
import { Button } from '@/components/kit'
import type { Suggestion } from '@/db/types'
import { useCurrency } from '@/money/CurrencyContext'
import { useBack } from '@/nav/useBack'
import { asTransaction, useSuggestions } from '@/review/api'
import { formatWhen, listChanges } from '@/review/changes'
import { confirmSuggestion, dismissSuggestion, reviseSuggestion } from '@/review/store'

const WANTS = {
  add: 'wants to add this',
  edit: 'wants to change this',
  delete: 'wants to delete this',
}

/** One suggestion in the ledger's own details view. Its edits stay on the suggestion. */
export default function ReviewDetail() {
  const { suggestionId } = useParams()
  const data = useSuggestions()
  const suggestion = data?.find((item) => item.id === suggestionId)
  const transaction = suggestion && asTransaction(suggestion)
  return (
    <Page
      title={transaction?.title ?? 'Suggestion'}
      subtitle={transaction && TYPE_STYLE[transaction.transaction_type].label}
      back="/money/review"
    >
      {suggestion ? (
        <SuggestionView key={suggestion.id} suggestion={suggestion} />
      ) : (
        <p className="text-muted-foreground">
          {data ? 'This suggestion was already answered.' : 'Loading…'}
        </p>
      )}
    </Page>
  )
}

function SuggestionView({ suggestion }: { suggestion: Suggestion }) {
  const { currency } = useCurrency()
  const back = useBack('/money/review')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const { id, action, current, proposed, outdated, problem } = suggestion

  async function answer(save: () => Promise<void>) {
    setBusy(true)
    setFailure('')
    try {
      await save()
      back.go()
    } catch (error) {
      console.error('Unable to save the answer', error)
      setFailure('Couldn’t save your answer. Try again.')
      setBusy(false)
    }
  }

  return (
    <TransactionView
      transaction={asTransaction(suggestion)}
      canEditTitle
      editLabel="Edit"
      onSave={(values) => reviseSuggestion(id, values)}
      // Nothing to correct in a delete, or once the transaction itself has moved on.
      readOnly={(action === 'delete' || outdated) && <></>}
      notice={
        <div className="space-y-2">
          <Note icon={<Sparkles size={16} />} tone="bg-primary/10 text-primary">
            {suggestion.source} {WANTS[action]}.
          </Note>
          {suggestion.possible_duplicate && (
            <Warning>
              You may already have this: {suggestion.possible_duplicate.title},{' '}
              {formatWhen(suggestion.possible_duplicate.transaction_date)}.
            </Warning>
          )}
          {outdated && (
            <Warning>
              This transaction has changed since, so this can’t be applied. Dismiss it and ask your
              assistant again.
            </Warning>
          )}
          {problem && !outdated && <Warning>Couldn’t be saved: {problem}.</Warning>}
          {action === 'edit' && (
            <dl
              aria-label="What changes"
              className="space-y-1.5 rounded-xl bg-white/[0.04] px-3 py-2.5 text-sm"
            >
              {listChanges(current!, proposed!, currency).map((change) => (
                <div key={change.label} className="flex gap-3">
                  <dt className="w-24 shrink-0 text-muted-foreground">{change.label}</dt>
                  <dd className="min-w-0 break-words">
                    <s className="text-muted-foreground">{change.from}</s>{' '}
                    <span aria-hidden="true">→</span>{' '}
                    <span className="font-semibold">{change.to}</span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      }
      actions={(editing) =>
        !editing && (
          // Stays above the bottom bar, so answering never needs a scroll.
          <div className="review-answers">
            {failure && (
              <p role="alert" className="text-sm text-destructive">
                {failure}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={busy}
                onClick={() => void answer(() => dismissSuggestion(id))}
              >
                <X size={17} aria-hidden="true" />
                Dismiss
              </Button>
              {!outdated && (
                <Button
                  className="flex-1"
                  disabled={busy}
                  onClick={() => void answer(() => confirmSuggestion(suggestion, currency))}
                >
                  <Check size={17} strokeWidth={2.6} aria-hidden="true" />
                  Confirm
                </Button>
              )}
            </div>
          </div>
        )
      }
    />
  )
}

function Note({ icon, tone, children }: { icon: ReactNode; tone: string; children: ReactNode }) {
  return (
    <p className={`flex gap-2 rounded-xl px-3 py-2 text-sm ${tone}`}>
      <span aria-hidden="true" className="mt-0.5 shrink-0">
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </p>
  )
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <Note icon={<TriangleAlert size={16} />} tone="bg-[#f5ae4b]/10 text-[#f5c67f]">
      {children}
    </Note>
  )
}
