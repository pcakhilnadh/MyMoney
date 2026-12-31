import { Page } from '@/components/Page'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button, Card, Input, ListItem, SectionTitle, Select } from '@/components/kit'
import { db } from '@/db/db'
import { useAction, useGroups, useInvitations } from '@/groups/hooks'
import { JoinGroupWithCode } from '@/groups/JoinCode'
import type { Group } from '@/groups/types'
import { useSync } from '@/sync/SyncProvider'
import { useCurrency } from '@/money/CurrencyContext'
import { Plus } from 'lucide-react'

const TYPES = ['family', 'trip', 'roommates', 'friends', 'other']

export default function Groups() {
  const { currency } = useCurrency()
  const location = useLocation()
  const groups = useGroups()
  const invites = useInvitations()
  const sync = useSync()
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState('friends')
  const create = useAction<{ name: string; group_type: string; currency: string }, Group>(
    '/money/groups',
    [],
  )
  const join = useAction<{ id: string }>((b) => `/money/groups/${b.id}/join`, [])
  const locationState = location.state
  const groupDeleteError =
    locationState &&
    typeof locationState === 'object' &&
    'groupDeleteError' in locationState &&
    typeof locationState.groupDeleteError === 'string'
      ? locationState.groupDeleteError
      : null

  if (groups === undefined || invites === undefined)
    return (
      <Page title="Groups" subtitle="Shared spending" back="/money/settings">
        <p className="text-muted-foreground">Loading groups…</p>
      </Page>
    )

  if (!sync.lastSyncedAt && sync.state === 'error')
    return (
      <Page title="Groups" subtitle="Shared spending" back="/money/settings">
        <Card>
          <p className="font-semibold">Groups could not be synced.</p>
          <p className="text-sm text-muted-foreground">{sync.error}</p>
          <Button className="mt-3" onClick={() => void sync.syncNow('money')}>
            Retry
          </Button>
        </Card>
      </Page>
    )

  if (groups.length === 0 && invites.length === 0 && !sync.lastSyncedAt && sync.state !== 'error')
    return (
      <Page title="Groups" subtitle="Shared spending" back="/money/settings">
        <p className="text-muted-foreground">Loading groups…</p>
      </Page>
    )

  return (
    <Page
      title={showForm ? 'New group' : 'Groups'}
      subtitle={showForm ? 'Share spending with others' : 'Shared spending'}
      back={
        showForm
          ? () => {
              setName('')
              setType('friends')
              setShowForm(false)
            }
          : '/money/settings'
      }
      actions={
        !showForm && (
          <button
            type="button"
            aria-label="Add group"
            className="page-main"
            onClick={() => setShowForm(true)}
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Add
          </button>
        )
      }
    >
      {groupDeleteError && (
        <p role="alert" className="text-sm text-destructive">
          {groupDeleteError}
        </p>
      )}
      {!showForm && (
        <>
          {invites.map((g) => (
            <Card key={g.id} className="flex items-center justify-between">
              <div>
                <div className="font-semibold">{g.name}</div>
                <div className="text-sm text-muted-foreground">You have been invited</div>
              </div>
              <Button
                size="sm"
                onClick={() =>
                  join.mutate(
                    { id: g.id },
                    {
                      onSuccess: async () => {
                        await db.groups.update(g.id, { membership_status: 'active' })
                        await sync.syncNow()
                      },
                    },
                  )
                }
              >
                Join
              </Button>
            </Card>
          ))}
          {groups.length === 0 && (
            <p className="py-4 text-center text-muted-foreground">No groups yet</p>
          )}
          {groups.map((g) => (
            <Link key={g.id} to={`/money/groups/${g.id}`} className="block">
              <ListItem title={g.name} subtitle={g.group_type} />
            </Link>
          ))}
          <JoinGroupWithCode />
        </>
      )}
      {showForm && (
        <div className="surface space-y-3 rounded-card p-5">
          <SectionTitle>Create New Group</SectionTitle>
          <Input placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} />
          <Select
            aria-label="Group type"
            value={type}
            onValueChange={setType}
            options={TYPES.map((groupType) => ({ value: groupType, label: groupType }))}
          />
          <Button
            className="w-full"
            disabled={!name.trim() || create.isPending}
            onClick={() =>
              create.mutate(
                { name: name.trim(), group_type: type, currency },
                {
                  onSuccess: async (group) => {
                    await db.groups.put({ ...group, membership_status: 'active' })
                    await sync.syncNow()
                    setName('')
                    setType('friends')
                    setShowForm(false)
                  },
                },
              )
            }
          >
            Create Group
          </Button>
        </div>
      )}
    </Page>
  )
}
