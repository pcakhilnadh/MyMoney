import { useEffect, useSyncExternalStore } from 'react'
import { BUILD, fetchServerVersion, matchVersions, type ServerVersion } from '@/lib/version'

/** What the server last said it runs. Shared, so every place that offers an update agrees. */
let server: ServerVersion | null = null
let checking: Promise<void> | null = null
let checkedAt = 0
const listeners = new Set<() => void>()

/** Asks the server again, unless that was done less than `gap` ms ago. */
export function checkServerVersion(gap = 0): Promise<void> {
  if (checking) return checking
  if (Date.now() - checkedAt < gap) return Promise.resolve()
  checking = fetchServerVersion()
    .then((version) => {
      server = version
      checkedAt = Date.now()
      listeners.forEach((listener) => listener())
    })
    .catch((error: unknown) => {
      // Offline or unreachable: keep the last answer and ask again next time.
      console.warn('Unable to check the server version', error)
    })
    .finally(() => {
      checking = null
    })
  return checking
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The deployed version when this build should be reloaded to get it, otherwise null. */
export function useAvailableUpdate(): string | null {
  const latest = useSyncExternalStore(subscribe, () => server)
  if (!latest) return null
  const match = matchVersions(BUILD, latest)
  return match === 'update' || match === 'unsupported' ? latest.version : null
}

/** Checks each time the screen using it opens. */
export function useVersionCheck() {
  useEffect(() => {
    void checkServerVersion()
  }, [])
}
