import { useState, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { useDialog } from '@/components/DialogProvider'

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
    <section className="space-y-2" aria-label={title}>
      <div className="flex items-center gap-1.5 px-1 text-xs font-semibold text-(--tile-light)">
        <h3>{title}</h3>
        {!!count && (
          <span className="rounded-full bg-white/10 px-1.5 leading-[18px] tabular-nums">
            {count}
          </span>
        )}
      </div>
      {children}
    </section>
  )
}

export function ConnectionNote({ children }: { children: ReactNode }) {
  return <p className="notification text-sm text-[#b6b8c8]">{children}</p>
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
    <li aria-busy={busy} className="notification">
      <span
        aria-hidden="true"
        className={`notification-icon transition-opacity ${busy ? 'opacity-40' : ''}`}
      >
        {icon}
      </span>
      <div className={`min-w-0 flex-1 transition-opacity ${busy ? 'opacity-50' : ''}`}>
        <p className="text-sm leading-snug font-semibold break-words">{title}</p>
        <p role="status" className="text-xs text-[#b6b8c8]">
          {busy ? 'Disconnecting…' : text}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Disconnect ${title}`}
        disabled={busy}
        onClick={() => void disconnect()}
        className="panel-button w-24"
      >
        {busy ? (
          <LoaderCircle
            size={18}
            aria-hidden="true"
            className="animate-spin motion-reduce:animate-none"
          />
        ) : (
          'Disconnect'
        )}
      </button>
    </li>
  )
}
