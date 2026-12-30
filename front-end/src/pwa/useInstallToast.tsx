import type { ReactNode } from 'react'
import { Share, Smartphone } from 'lucide-react'
import type { ToastItem } from '@/components/ToastStack'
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
  const shared = {
    id: 'install',
    label: 'Install MyTracker',
    icon: <Smartphone size={18} />,
    title: 'Install MyTracker',
  }
  if (method !== 'prompt')
    return {
      ...shared,
      text: INSTALL_STEPS[method],
      button: { text: 'Got it', label: 'Dismiss install prompt', onClick: dismiss },
    }
  return {
    ...shared,
    text: (
      <>
        Works offline too.{' '}
        <button
          type="button"
          aria-label="Dismiss install prompt"
          onClick={dismiss}
          className="-m-2 p-2 font-medium text-white underline underline-offset-2"
        >
          Not now
        </button>
      </>
    ),
    button: {
      text: 'Install',
      label: 'Install MyTracker as an app',
      onClick: () =>
        void install().catch((error: unknown) => {
          console.error('Unable to open the app install prompt', error)
        }),
    },
  }
}
