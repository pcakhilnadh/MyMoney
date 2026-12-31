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

/**
 * What's deployed when this build should be reloaded to get it, otherwise null. `version` is null
 * when the changes came without a new version number.
 */
export function useAvailableUpdate(): { version: string | null } | null {
  const latest = useSyncExternalStore(subscribe, () => server)
  if (!latest) return null
  const match = matchVersions(BUILD, latest)
  if (match !== 'update' && match !== 'unsupported') return null
  return { version: latest.version === BUILD.version ? null : latest.version }
}

/** Checks each time the screen using it opens. */
export function useVersionCheck() {
  useEffect(() => {
    void checkServerVersion()
  }, [])
}
