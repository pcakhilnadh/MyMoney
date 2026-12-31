import { useEffect, useState } from 'react'
import { CircleArrowUp } from 'lucide-react'
import type { ToastItem } from '@/components/ToastStack'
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
  const update = useAvailableUpdate()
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

  if (!update) return null

  return {
    id: 'update',
    label: 'New version',
    icon: <CircleArrowUp size={18} />,
    title: 'New version available',
    text: update.version
      ? `Refresh to get version ${update.version}.`
      : 'Refresh to get the latest changes.',
    permanent: true,
    button: {
      text: updating ? 'Updating…' : 'Refresh',
      disabled: updating,
      onClick: () => {
        setUpdating(true)
        void reloadToUpdate()
      },
    },
  }
}
