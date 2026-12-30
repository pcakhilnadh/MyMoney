import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { reloadToUpdate } from './update'
import { checkServerVersion, useAvailableUpdate } from './useServerVersion'

const CHECK_EVERY_MS = 30 * 60_000
/** Coming back to the app checks again, but not on every switch between apps. */
const CHECK_GAP_MS = 5 * 60_000

/**
 * A message on every screen while a newer version is deployed: exactly when the profile offers
 * "Reload to update". It stays until the app is refreshed.
 */
export function UpdatePrompt() {
  const version = useAvailableUpdate()
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    const check = () => void checkServerVersion(CHECK_GAP_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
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
      data-update-prompt=""
      className="surface pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-3"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">New version available</p>
        <p className="text-xs text-muted-foreground">Refresh to get version {version}.</p>
      </div>
      <button
        type="button"
        disabled={updating}
        onClick={() => {
          setUpdating(true)
          void reloadToUpdate()
        }}
        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#4b8bff] px-3 py-2 text-sm font-semibold text-[#08101f] focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-70"
      >
        <RefreshCw
          size={14}
          aria-hidden="true"
          className={updating ? 'animate-spin motion-reduce:animate-none' : ''}
        />
        {updating ? 'Updating…' : 'Refresh'}
      </button>
    </aside>
  )
}
