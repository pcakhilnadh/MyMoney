import { useState, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { useDialog } from '@/components/DialogProvider'
import { SectionTitle } from '@/components/kit'

/** A titled list of what is connected to the account, with how many there are. */
export function ConnectionSection({
  title,
  count,
  children,
}: {
  title: string
  count?: number
  children: ReactNode
}) {
  return (
    <section className="space-y-2.5" aria-label={title}>
      <div className="flex items-center justify-between px-1">
        <SectionTitle>{title}</SectionTitle>
        {count !== undefined && <span className="cyber-session-count">{count}</span>}
      </div>
      {children}
    </section>
  )
}

export function ConnectionNote({ children }: { children: ReactNode }) {
  return (
    <p className="cyber-panel surface rounded-card px-4 py-3 text-sm text-muted-foreground">
      {children}
    </p>
  )
}

/**
 * One connection: an icon, a heading, a line below it and Disconnect. After confirming, the card
 * waits with a spinner until the server has answered; its list then removes it.
 */
export function ConnectionCard({
  icon,
  title,
  text,
  warning,
  onDisconnect,
}: {
  icon: ReactNode
  title: string
  text: string
  /** What the confirmation says will happen. */
  warning: string
  /** Ends the connection and takes it off the list. */
  onDisconnect: () => Promise<void>
}) {
  const { confirm, notify } = useDialog()
  const [busy, setBusy] = useState(false)

  async function disconnect() {
    const confirmed = await confirm({
      title: `Disconnect ${title}?`,
      message: warning,
      confirmLabel: 'Disconnect',
      tone: 'destructive',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await onDisconnect()
    } catch (error) {
      console.error('Unable to disconnect', error)
      setBusy(false)
      await notify({
        title: 'Could not disconnect',
        message: `${title} is still connected. Check your internet connection and try again.`,
      })
    }
  }

  return (
    <li
      aria-busy={busy}
      className="cyber-panel surface flex min-h-16 items-center gap-3 rounded-card px-4 py-3"
    >
      <span
        aria-hidden="true"
        className={`flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary transition-opacity ${busy ? 'opacity-40' : ''}`}
      >
        {icon}
      </span>
      <div className={`min-w-0 flex-1 transition-opacity ${busy ? 'opacity-50' : ''}`}>
        <p className="font-semibold break-words">{title}</p>
        <p role="status" className="text-xs text-muted-foreground">
          {busy ? 'Disconnecting…' : text}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Disconnect ${title}`}
        disabled={busy}
        onClick={() => void disconnect()}
        className="flex h-9 w-24 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        {busy ? (
          <LoaderCircle
            size={18}
            aria-hidden="true"
            className="animate-spin text-primary motion-reduce:animate-none"
          />
        ) : (
          'Disconnect'
        )}
      </button>
    </li>
  )
}
