import { useState } from 'react'
import { useInstallToast } from '@/pwa/useInstallToast'
import { useUpdateToast } from '@/pwa/useUpdateToast'
import { ToastStack, type ToastItem } from './ToastStack'

/**
 * What the app itself has to say: a newer version, or that it can be installed. It stays until it
 * is dealt with. What the user's own data has to say is under the bell; see notifications.
 */
export function AppToasts() {
  const [open, setOpen] = useState(false)
  const items = [useUpdateToast(), useInstallToast()].filter(
    (item): item is ToastItem => item !== null,
  )
  return (
    <div className="app-messages pointer-events-none fixed inset-x-0 bottom-24 z-50 mx-auto max-w-md px-4">
      <ToastStack items={items} open={open} onOpenChange={setOpen} />
    </div>
  )
}
