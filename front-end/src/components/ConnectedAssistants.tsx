import { Sparkles } from 'lucide-react'
import { ApiError } from '@/auth/api'
import { useDialog } from '@/components/DialogProvider'
import { Button, Card, SectionTitle } from '@/components/kit'
import { useAction, useApi } from '@/groups/hooks'

interface Connection {
  id: string
  name: string
  connected_at: string
  last_used_at: string
}

const KEY = ['assistants']
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' })
const moment = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/** The AI assistants the user has connected, each with a way to disconnect it. */
export function ConnectedAssistants() {
  const { confirm, notify } = useDialog()
  const assistants = useApi<Connection[]>(KEY, '/assistants')
  const disconnect = useAction<string>((id) => `/assistants/${id}`, [KEY], 'DELETE')

  async function end(connection: Connection) {
    const confirmed = await confirm({
      title: `Disconnect ${connection.name}?`,
      message:
        'It can no longer see your money data or suggest changes. What it already suggested stays in Review.',
      confirmLabel: 'Disconnect',
      tone: 'destructive',
    })
    if (!confirmed) return
    try {
      await disconnect.mutateAsync(connection.id)
    } catch (error) {
      console.error('Unable to disconnect the assistant', error)
      if (error instanceof ApiError && error.status === 404) {
        void assistants.refetch()
        return
      }
      await notify({
        title: 'Could not disconnect',
        message: `${connection.name} is still connected. Check your internet connection and try again.`,
      })
    }
  }

  return (
    <section className="space-y-2.5" aria-label="Connected AI assistants">
      <div className="px-1">
        <SectionTitle>Connected AI assistants</SectionTitle>
      </div>
      <Card className="cyber-panel space-y-3">
        {assistants.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!assistants.data && !assistants.isLoading && (
          <p className="text-sm text-muted-foreground">
            Connect to the internet to see your assistants.
          </p>
        )}
        {assistants.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">No assistant is connected.</p>
        )}
        {assistants.data?.map((connection) => (
          <div
            key={connection.id}
            className="flex items-center gap-3 border-b border-border/60 pb-3 last:border-0 last:pb-0"
          >
            <Sparkles size={18} className="shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{connection.name}</p>
              <p className="text-xs text-muted-foreground">
                Connected {day(connection.connected_at)}
              </p>
              <p className="text-xs text-muted-foreground">
                Last used {moment(connection.last_used_at)}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Disconnect ${connection.name}`}
              disabled={disconnect.isPending}
              onClick={() => void end(connection)}
            >
              Disconnect
            </Button>
          </div>
        ))}
      </Card>
    </section>
  )
}
