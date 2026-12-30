import { useEffect, useState } from 'react'
import { CircleArrowUp, RefreshCw } from 'lucide-react'
import { TOAST_ACTION, type ToastItem } from '@/components/ToastStack'
import { reloadToUpdate } from './update'
import { checkServerVersion, useAvailableUpdate } from './useServerVersion'

const CHECK_EVERY_MS = 30 * 60_000
/** Coming back to the app checks again, but not on every switch between apps. */
const CHECK_GAP_MS = 5 * 60_000

/**
 * A message on every screen while a newer version is deployed: exactly when the profile offers
 * "Reload to update". It stays until the app is refreshed.
 */
export function useUpdateToast(): ToastItem | null {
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

  return {
    id: 'update',
    label: 'New version',
    icon: <CircleArrowUp size={18} />,
    title: 'New version available',
    text: `Refresh to get version ${version}.`,
    permanent: true,
    actions: (
      <button
        type="button"
        disabled={updating}
        onClick={() => {
          setUpdating(true)
          void reloadToUpdate()
        }}
        className={TOAST_ACTION}
      >
        <RefreshCw
          size={14}
          aria-hidden="true"
          className={updating ? 'animate-spin motion-reduce:animate-none' : ''}
        />
        {updating ? 'Updating…' : 'Refresh'}
      </button>
    ),
  }
}
