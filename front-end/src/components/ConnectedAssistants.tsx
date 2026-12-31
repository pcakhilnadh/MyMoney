import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sparkles } from 'lucide-react'
import { api } from '@/auth/api'
import { useAuth } from '@/auth/AuthContext'
import { ConnectionCard, ConnectionNote, ConnectionSection } from '@/components/Connections'
import { db, type Assistant } from '@/db/db'
import { endOnServer, moment } from '@/lib/connections'

const KEY = ['assistants']

/**
 * The AI assistants the user has connected, each with a way to disconnect it. Shown from this
 * device at once, and offline, while the server's list replaces it.
 */
export function ConnectedAssistants() {
  const { token } = useAuth()
  const queries = useQueryClient()
  const { isLoading } = useQuery({
    queryKey: KEY,
    queryFn: async ({ signal }) => {
      const items = await api<Assistant[]>('/assistants', token ?? '', { signal })
      signal.throwIfAborted()
      await db.assistants.put({ key: 'list', items })
      return items
    },
    enabled: !!token,
  })
  const stored = useLiveQuery(async () => (await db.assistants.get('list')) ?? null, [])
  const data = stored?.items

  async function disconnect(id: string) {
    await endOnServer(api(`/assistants/${id}`, token ?? '', { method: 'DELETE' }))
    // A list still on its way could bring it back.
    await queries.cancelQueries({ queryKey: KEY })
    await db.assistants.update('list', (list) => {
      list.items = list.items.filter((item) => item.id !== id)
    })
  }

  return (
    <ConnectionSection title="Connected AI assistants" count={data?.length}>
      {!data && (
        <ConnectionNote>
          {isLoading || stored === undefined
            ? 'Loading…'
            : 'Connect to the internet to see your assistants.'}
        </ConnectionNote>
      )}
      {data?.length === 0 && <ConnectionNote>No assistant is connected.</ConnectionNote>}
      {!!data?.length && (
        <ul className="space-y-2">
          {data.map((connection) => (
            <ConnectionCard
              key={connection.id}
              icon={<Sparkles size={18} />}
              title={connection.name}
              text={`Last used ${moment(connection.last_used_at)}`}
              warning={`Connected ${moment(connection.connected_at)}. It can no longer see your money data or suggest changes. What it already suggested stays in Review.`}
              onDisconnect={() => disconnect(connection.id)}
            />
          ))}
        </ul>
      )}
    </ConnectionSection>
  )
}
