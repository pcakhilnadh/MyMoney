import { TYPE_STYLE } from '@/components/TransactionList'
import { Page } from '@/components/Page'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useParams } from 'react-router-dom'
import { Sparkles, Trash2 } from 'lucide-react'
import { useDialog } from '@/components/DialogProvider'
import { TransactionView } from '@/components/TransactionView'
import { Button } from '@/components/kit'
import { merchantsRepo, transactionsRepo } from '@/db/repos'
import type { Transaction } from '@/db/types'
import { useBack } from '@/nav/useBack'

export default function TransactionDetail() {
  const { confirm } = useDialog()
  const { transactionId = '' } = useParams()
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const back = useBack('/money/transactions')
  const transaction = useLiveQuery(() => transactionsRepo.get(transactionId), [transactionId])

  if (transaction === undefined)
    return (
      <Page title="Transaction" back="/money/transactions">
        <p className="text-muted-foreground">Loading transaction…</p>
      </Page>
    )

  if (!transaction)
    return (
      <Page title="Transaction" back="/money/transactions">
        <p className="text-muted-foreground">Transaction not found.</p>
      </Page>
    )

  async function deleteTransaction({ id, title }: Transaction) {
    const confirmed = await confirm({
      title: `Delete ${title}?`,
      message: 'This transaction will be removed from your history.',
      confirmLabel: 'Delete transaction',
      tone: 'destructive',
    })
    if (!confirmed) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await transactionsRepo.remove(id)
      back.go()
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Unable to delete transaction.')
      setDeleting(false)
    }
  }

  return (
    <Page
      title={transaction.title}
      subtitle={TYPE_STYLE[transaction.transaction_type].label}
      back="/money/transactions"
    >
      <TransactionView
        transaction={transaction}
        notice={
          transaction.added_by && (
            <p className="flex w-fit max-w-full items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles size={13} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Added by AI · {transaction.added_by}</span>
            </p>
          )
        }
        onSave={async (values) => {
          if (values.merchant) await merchantsRepo.ensure(values.merchant)
          await transactionsRepo.update(transaction.id, values)
        }}
        readOnly={
          transaction.context !== 'personal' && (
            <p className="text-sm text-muted-foreground">
              Group transactions can’t be edited here yet.
            </p>
          )
        }
        actions={(busy) => (
          <Button
            variant="destructive"
            className="w-full"
            disabled={deleting || busy}
            onClick={() => void deleteTransaction(transaction)}
          >
            <Trash2 size={16} />
            {deleting ? 'Deleting…' : 'Delete transaction'}
          </Button>
        )}
      />
      {deleteError && (
        <p role="alert" className="text-sm text-destructive">
          {deleteError}
        </p>
      )}
    </Page>
  )
}
