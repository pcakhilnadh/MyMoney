import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { Sparkles, TriangleAlert } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { ApiError, api } from '@/auth/api'
import { TransactionView } from '@/components/TransactionView'
import { Button } from '@/components/kit'
import { merchantsRepo } from '@/db/repos'
import { useCurrency } from '@/money/CurrencyContext'
import { BackButton } from '@/nav/BackButton'
import { useBack } from '@/nav/useBack'
import { SUGGESTIONS_KEY, asTransaction, useSuggestions, type Suggestion } from '@/review/api'
import { formatWhen, listChanges } from '@/review/changes'
import { useSync } from '@/sync/SyncProvider'
import { useSendPendingChanges } from '@/sync/useSendPendingChanges'

const WANTS = {
  add: 'wants to add this',
  edit: 'wants to change this',
  delete: 'wants to delete this',
}

/** One suggestion in the ledger's own details view. Its edits stay on the suggestion. */
export default function ReviewDetail() {
  const { suggestionId } = useParams()
  const { data, isError } = useSuggestions()
  const suggestion = data?.find((item) => item.id === suggestionId)
  return (
    <div className="space-y-4">
      <BackButton fallback="/money/review" />
      {suggestion ? (
        <SuggestionView key={suggestion.id} suggestion={suggestion} />
      ) : (
        <p className="text-muted-foreground">
          {data
            ? 'This suggestion was already answered.'
            : isError || !navigator.onLine
              ? 'Connect to the internet to see this suggestion.'
              : 'Loading…'}
        </p>
      )}
    </div>
  )
}

function SuggestionView({ suggestion }: { suggestion: Suggestion }) {
  const { currency } = useCurrency()
  const token = useAuth().token ?? ''
  const queryClient = useQueryClient()
  const back = useBack('/money/review')
  const { syncNow } = useSync()
  const sendPendingChanges = useSendPendingChanges()
  const [busy, setBusy] = useState<'confirm' | 'dismiss' | null>(null)
  const [failure, setFailure] = useState('')
  const { id, action, current, proposed, outdated } = suggestion
  const path = `/money/suggestions/${id}`

  async function answer(reply: 'confirm' | 'dismiss') {
    setBusy(reply)
    setFailure('')
    try {
      // An edit made on this device moments ago has to be there first, so it isn't overwritten.
      if (reply === 'confirm' && !(await sendPendingChanges())) {
        setFailure('Some recent changes haven’t synced yet. Try again in a moment.')
        return
      }
      await api<void>(`${path}/${reply}`, token, { method: 'POST' })
      if (reply === 'confirm') {
        if (proposed?.merchant) await merchantsRepo.ensure(proposed.merchant)
        await syncNow('money')
      }
      back.go()
      queryClient.setQueryData<Suggestion[]>(SUGGESTIONS_KEY, (list) =>
        list?.filter((item) => item.id !== id),
      )
    } catch (error) {
      console.error('Unable to answer the suggestion', error)
      setFailure(
        error instanceof ApiError
          ? `${error.message}.`
          : 'Couldn’t reach the server. Check your connection and try again.',
      )
      // It may have been answered on another device, or its transaction changed.
      void queryClient.invalidateQueries({ queryKey: SUGGESTIONS_KEY })
    } finally {
      setBusy(null)
    }
  }

  return (
    <TransactionView
      transaction={asTransaction(suggestion)}
      canEditTitle
      editLabel="Edit"
      onSave={async (values) => {
        const revised = await api<Suggestion>(path, token, {
          method: 'PATCH',
          body: JSON.stringify(values),
        })
        queryClient.setQueryData<Suggestion[]>(SUGGESTIONS_KEY, (list) =>
          list?.map((item) => (item.id === id ? revised : item)),
        )
      }}
      // Nothing to correct in a delete, or once the transaction itself has moved on.
      readOnly={(action === 'delete' || outdated) && <></>}
      notice={
        <div className="space-y-2">
          <Note icon={<Sparkles size={16} />} tone="bg-primary/10 text-primary">
            {suggestion.source} {WANTS[action]}. It counts only after you confirm.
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
          <>
            {failure && !outdated && (
              <p role="alert" className="text-sm text-destructive">
                {failure}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={busy !== null}
                onClick={() => void answer('dismiss')}
              >
                {busy === 'dismiss' ? 'Dismissing…' : 'Dismiss'}
              </Button>
              {!outdated && (
                <Button
                  className="flex-1"
                  disabled={busy !== null}
                  onClick={() => void answer('confirm')}
                >
                  {busy === 'confirm' ? 'Saving…' : 'Confirm'}
                </Button>
              )}
            </div>
          </>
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
