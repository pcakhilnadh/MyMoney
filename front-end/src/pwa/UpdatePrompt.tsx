import { useEffect, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { BUILD, fetchServerVersion, matchVersions } from '@/lib/version'
import { reloadToUpdate } from './update'

const DISMISSED_KEY = 'mytracker.update.dismissed'
/** The version last refreshed for, so a refresh that didn't bring it isn't asked for again. */
const TRIED_KEY = 'mytracker.update.tried'
const CHECK_EVERY_MS = 30 * 60_000
/** Coming back to the app checks again, but not on every switch between apps. */
const CHECK_GAP_MS = 5 * 60_000

function remember(storage: Storage, key: string, version: string) {
  try {
    storage.setItem(key, version)
  } catch {
    // Without storage it is only forgotten sooner.
  }
}

function alreadyAnswered(version: string): boolean {
  try {
    return (
      localStorage.getItem(DISMISSED_KEY) === version ||
      sessionStorage.getItem(TRIED_KEY) === version
    )
  } catch {
    return false
  }
}

/**
 * A message on any screen when a newer version has been released. Dismissing it lasts until the
 * version after that; the profile keeps offering the update meanwhile.
 */
export function UpdatePrompt() {
  const [version, setVersion] = useState<string | null>(null)
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let checkedAt = 0
    const check = () => {
      if (Date.now() - checkedAt < CHECK_GAP_MS) return
      checkedAt = Date.now()
      fetchServerVersion(controller.signal).then(
        (server) => {
          const match = matchVersions(BUILD, server)
          const newer = match === 'update' || match === 'unsupported'
          setVersion(newer && !alreadyAnswered(server.version) ? server.version : null)
        },
        () => {
          // Offline or unreachable: ask again next time.
          checkedAt = 0
        },
      )
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  if (!version) return null

  return (
    <aside
      role="status"
      aria-label="New version"
      className="surface pointer-events-auto flex items-center gap-3 rounded-xl py-3 pr-2 pl-4"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">New version available</p>
        <p className="text-xs text-muted-foreground">Refresh to get version {version}.</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={updating}
          onClick={() => {
            setUpdating(true)
            remember(sessionStorage, TRIED_KEY, version)
            void reloadToUpdate()
          }}
          className="flex items-center gap-1.5 rounded-lg bg-[#4b8bff] px-3 py-2 text-sm font-semibold text-[#08101f] focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-70"
        >
          <RefreshCw
            size={14}
            aria-hidden="true"
            className={updating ? 'animate-spin motion-reduce:animate-none' : ''}
          />
          {updating ? 'Updating…' : 'Refresh'}
        </button>
        <button
          type="button"
          aria-label="Dismiss new version message"
          disabled={updating}
          onClick={() => {
            remember(localStorage, DISMISSED_KEY, version)
            setVersion(null)
          }}
          className="rounded-lg p-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
    </aside>
  )
}
