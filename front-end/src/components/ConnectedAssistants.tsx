import { useQueryClient } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { api } from '@/auth/api'
import { useAuth } from '@/auth/AuthContext'
import { ConnectionCard, ConnectionNote, ConnectionSection } from '@/components/Connections'
import { endOnServer, moment } from '@/lib/connections'
import { useApi } from '@/groups/hooks'

interface Connection {
  id: string
  name: string
  connected_at: string
  last_used_at: string
}

const KEY = ['assistants']

/** The AI assistants the user has connected, each with a way to disconnect it. */
export function ConnectedAssistants() {
  const { token } = useAuth()
  const queries = useQueryClient()
  const { data, isLoading } = useApi<Connection[]>(KEY, '/assistants')

  async function disconnect(id: string) {
    await endOnServer(api(`/assistants/${id}`, token ?? '', { method: 'DELETE' }))
    // A list still on its way could bring it back.
    await queries.cancelQueries({ queryKey: KEY })
    queries.setQueryData<Connection[]>(KEY, (all) => all?.filter((item) => item.id !== id))
  }

  return (
    <ConnectionSection title="Connected AI assistants" count={data?.length}>
      {!data && (
        <ConnectionNote>
          {isLoading ? 'Loading…' : 'Connect to the internet to see your assistants.'}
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
