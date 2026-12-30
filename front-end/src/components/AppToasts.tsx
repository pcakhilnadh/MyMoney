import { useState } from 'react'
import { useInstallToast } from '@/pwa/useInstallToast'
import { useUpdateToast } from '@/pwa/useUpdateToast'
import { useSuggestionToast } from '@/review/useSuggestionToast'
import { ToastStack, type ToastItem } from './ToastStack'

/** Everything the app itself has to say, in one pile. */
export function AppToasts() {
  const [open, setOpen] = useState(false)
  const others = [useUpdateToast(), useInstallToast()]
  const detected = useSuggestionToast({ open, piled: others.some((item) => item !== null) })
  const items = [detected, ...others].filter((item): item is ToastItem => item !== null)
  return (
    <div className="app-messages pointer-events-none fixed inset-x-0 bottom-24 z-50 mx-auto max-w-md px-4">
      <ToastStack items={items} open={open} onOpenChange={setOpen} />
    </div>
  )
}
