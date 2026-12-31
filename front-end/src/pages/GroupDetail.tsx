import { Plus } from 'lucide-react'
import { Page } from '@/components/Page'
import { txDay } from '@/lib/transaction-time'
import { useRef, useState } from 'react'
import { useDialog } from '@/components/DialogProvider'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Button,
  Card,
  CurrencyInput,
  Input,
  ListItem,
  SectionTitle,
  SegmentedControl,
  Select,
} from '@/components/kit'
import { db } from '@/db/db'
import { useAction, useBalances, useGroupTxs, useGroups, useMe, useMembers } from '@/groups/hooks'
import { GroupJoinCode } from '@/groups/JoinCode'
import { memberLabel, type Member } from '@/groups/types'
import { formatMinor } from '@/lib/money'
import { useSync } from '@/sync/SyncProvider'
import { useCurrency } from '@/money/CurrencyContext'

const TABS = ['Expenses', 'Balances', 'Members'] as const

export default function GroupDetail() {
  const { confirm } = useDialog()
  const { currency } = useCurrency()
  const navigate = useNavigate()
  const { groupId = '' } = useParams()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Expenses')
  const [deleteStarting, setDeleteStarting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deleteInProgress = useRef(false)
  const groups = useGroups()
  const group = groups?.find((g) => g.id === groupId)
  const sync = useSync()
  const members = useMembers(groupId)
  const txs = useGroupTxs(groupId)
  const balances = useBalances(groupId)
  const me = useMe().data

  const byUser = new Map<string, Member>(
    (members.data ?? []).filter((m) => m.user_id).map((m) => [m.user_id as string, m]),
  )
  const label = (uid: string) => (uid === me?.id ? 'You' : memberLabel(byUser.get(uid)))
  const myNet = me ? (balances.data?.net[me.id] ?? 0) : 0
  const myRole = members.data?.find((m) => m.user_id === me?.id)?.role
  const removeGroup = useAction<{ id: string }>((b) => `/money/groups/${b.id}`, [], 'DELETE')
  const leaveGroup = useAction<{ id: string }>(
    (b) => `/money/groups/${b.id}/members/me`,
    [
      ['members', groupId],
      ['balances', groupId],
      ['gtx', groupId],
    ],
    'DELETE',
  )

  const [email, setEmail] = useState('')
  const invite = useAction<{ email: string }>(`/money/groups/${groupId}/members`, [
    ['members', groupId],
  ])
  const [settleTo, setSettleTo] = useState('')
  const [amount, setAmount] = useState(0)
  const settle = useAction<{ receiver_user_id: string; amount_minor: number; group_id: string }>(
    '/money/settlements',
    [['balances', groupId]],
  )

  const deleteGroup = async () => {
    if (deleteInProgress.current) return
    if (!group) {
      setDeleteError('This group is no longer available in the local list.')
      return
    }

    deleteInProgress.current = true
    setDeleteStarting(true)
    setDeleteError(null)
    try {
      await db.groups.delete(groupId)
    } catch (error) {
      deleteInProgress.current = false
      setDeleteStarting(false)
      setDeleteError(
        error instanceof Error ? error.message : 'Unable to remove the group from the local list.',
      )
      return
    }

    navigate('/money/groups')
    try {
      await removeGroup.mutateAsync({ id: groupId })
    } catch (error) {
      let message = `Could not delete the group: ${error instanceof Error ? error.message : 'Unknown error'}`
      try {
        await db.groups.put(group)
      } catch (restoreError) {
        console.error('Unable to restore the group after deletion failed', restoreError)
        message += ' The group could not be restored locally.'
      }
      navigate('/money/groups', { replace: true, state: { groupDeleteError: message } })
      void sync.syncNow().catch((syncError: unknown) => {
        console.error('Unable to sync after group deletion failed', syncError)
      })
      return
    }

    void sync.syncNow().catch((error: unknown) => {
      console.error('Unable to sync after group deletion', error)
    })
  }

  return (
    <Page
      title={group?.name ?? 'Group'}
      subtitle="Shared spending"
      back="/money/groups"
      actions={
        <Link
          to={`/money/expenses/new?groupId=${groupId}`}
          aria-label="Add group expense"
          className="page-main"
        >
          <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
          Add
        </Link>
      }
    >
      <Card className="grid grid-cols-2 gap-2 text-center">
        <div>
          <div className="text-sm text-muted-foreground">Total expenses</div>
          <div className="text-xl font-bold">
            {formatMinor(
              (txs.data ?? []).reduce((n, t) => n + t.amount_minor, 0),
              currency,
            )}
          </div>
        </div>
        <div>
          <div className="text-sm text-muted-foreground">
            {myNet < 0 ? 'You owe' : 'You are owed'}
          </div>
          <div className={`text-xl font-bold ${myNet < 0 ? 'text-destructive' : ''}`}>
            {formatMinor(Math.abs(myNet), currency)}
          </div>
        </div>
      </Card>
      <SegmentedControl options={[...TABS]} value={tab} onChange={setTab} />

      {tab === 'Expenses' && (
        <div className="space-y-2">
          {txs.data?.length === 0 && (
            <p className="py-4 text-center text-muted-foreground">No expenses yet</p>
          )}
          {txs.data?.map((t) => (
            <ListItem
              key={t.id}
              title={t.title}
              subtitle={`Paid by ${label(t.splits.find((s) => s.paid_minor > 0)?.user_id ?? t.owner_user_id)} · ${txDay(t.transaction_date).slice(0, 10)}`}
              trailing={formatMinor(t.amount_minor, currency)}
            />
          ))}
        </div>
      )}

      {tab === 'Balances' && (
        <div className="space-y-3">
          {balances.data?.transfers.length === 0 && (
            <p className="py-4 text-center text-muted-foreground">All settled up</p>
          )}
          {balances.data?.transfers.map((t, i) => (
            <ListItem
              key={i}
              title={`${label(t.from)} ${t.from === me?.id ? 'owe' : 'owes'} ${label(t.to)}`}
              trailing={formatMinor(t.amount_minor, currency)}
            />
          ))}
          <div className="surface space-y-3 rounded-card p-5">
            <SectionTitle>Record a payment</SectionTitle>
            <Select
              aria-label="Pay to"
              value={settleTo}
              onValueChange={setSettleTo}
              placeholder="Paid to…"
              options={[...byUser]
                .filter(([id]) => id !== me?.id)
                .map(([id, member]) => ({ value: id, label: memberLabel(member) }))}
            />
            <CurrencyInput label="Amount" value={amount} onChange={setAmount} />
            <Button
              className="w-full"
              disabled={!settleTo || amount <= 0 || settle.isPending}
              onClick={() =>
                settle.mutate(
                  { receiver_user_id: settleTo, amount_minor: amount, group_id: groupId },
                  { onSuccess: () => setAmount(0) },
                )
              }
            >
              Record Settlement
            </Button>
            {settle.error && <p className="text-sm text-destructive">{settle.error.message}</p>}
          </div>
        </div>
      )}

      {tab === 'Members' && (
        <div className="space-y-2">
          {members.data?.map((m) => (
            <ListItem
              key={m.id}
              title={memberLabel(m)}
              subtitle={`${m.email} · ${m.role}${m.status === 'inactive' ? ' · Left' : ''}`}
              trailing={
                m.status === 'invited' ? (
                  <span className="text-sm font-medium text-muted-foreground">Invited</span>
                ) : m.status === 'inactive' && (myRole === 'owner' || myRole === 'admin') ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={invite.isPending}
                    onClick={() => invite.mutate({ email: m.email })}
                  >
                    Invite again
                  </Button>
                ) : undefined
              }
            />
          ))}
          {myRole && myRole !== 'owner' && (
            <div className="space-y-2 pt-2">
              <Button
                variant="outline"
                className="w-full text-destructive"
                disabled={leaveGroup.isPending}
                onClick={async () => {
                  const confirmed = await confirm({
                    title: `Leave ${group?.name}?`,
                    message: 'You will no longer see this group.',
                    confirmLabel: 'Leave group',
                    tone: 'destructive',
                  })
                  if (confirmed)
                    leaveGroup.mutate(
                      { id: groupId },
                      {
                        onSuccess: async () => {
                          await db.groups.delete(groupId)
                          await sync.syncNow()
                          navigate('/money/groups')
                        },
                      },
                    )
                }}
              >
                Leave Group
              </Button>
              {leaveGroup.error && (
                <p className="text-sm text-destructive">{leaveGroup.error.message}</p>
              )}
            </div>
          )}
          {(myRole === 'owner' || myRole === 'admin') && (
            <div className="surface flex gap-2 rounded-card p-4">
              <Input
                placeholder="Add by email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button
                disabled={!email.includes('@') || invite.isPending}
                onClick={() => invite.mutate({ email }, { onSuccess: () => setEmail('') })}
              >
                Add
              </Button>
            </div>
          )}
          {invite.isSuccess && (
            <p className="text-sm text-muted-foreground">
              Invitation saved. We email them if mail is set up.
            </p>
          )}
          {invite.error && <p className="text-sm text-destructive">{invite.error.message}</p>}
          {(myRole === 'owner' || myRole === 'admin') && <GroupJoinCode groupId={groupId} />}
        </div>
      )}
      {myRole === 'owner' && (
        <Button
          variant="outline"
          className="w-full text-destructive"
          disabled={removeGroup.isPending || deleteStarting}
          onClick={async () => {
            const confirmed = await confirm({
              title: `Delete ${group?.name}?`,
              message: 'This removes the group for all members.',
              confirmLabel: 'Delete group',
              tone: 'destructive',
            })
            if (confirmed) void deleteGroup()
          }}
        >
          Delete Group
        </Button>
      )}
      {deleteError && (
        <p role="alert" className="text-sm text-destructive">
          {deleteError}
        </p>
      )}
    </Page>
  )
}
