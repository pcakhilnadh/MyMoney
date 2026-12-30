import type { ReactNode } from 'react'
import { Share, Smartphone, X } from 'lucide-react'
import { TOAST_ACTION, type ToastItem } from '@/components/ToastStack'
import { useInstall } from './useInstall'

const INSTALL_STEPS: Record<'ios' | 'safari-mac' | 'firefox-android', ReactNode> = {
  ios: (
    <>
      Tap <Share className="inline size-3.5 align-[-2px]" aria-label="Share" /> Share, then{' '}
      <b>Add to Home Screen</b>.
    </>
  ),
  'safari-mac': (
    <>
      In Safari, choose <b>File → Add to Dock</b>.
    </>
  ),
  'firefox-android': (
    <>
      Open the Firefox menu <b>⋮</b>, then tap <b>Install</b> or <b>Add to Home screen</b>.
    </>
  ),
}

/** Offers to install the app, until that is done or dismissed. */
export function useInstallToast(): ToastItem | null {
  const { method, dismissed, dismiss, install } = useInstall()
  if (!method || dismissed) return null
  return {
    id: 'install',
    label: 'Install MyTracker',
    icon: <Smartphone size={18} />,
    title: 'Install MyTracker',
    text: method === 'prompt' ? 'Quick access, including offline.' : INSTALL_STEPS[method],
    actions: (
      <>
        {method === 'prompt' && (
          <button
            type="button"
            aria-label="Install MyTracker as an app"
            onClick={() =>
              void install().catch((error: unknown) => {
                console.error('Unable to open the app install prompt', error)
              })
            }
            className={TOAST_ACTION}
          >
            Install
          </button>
        )}
        <button
          type="button"
          aria-label="Dismiss install prompt"
          onClick={dismiss}
          className="rounded-lg p-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </>
    ),
  }
}
