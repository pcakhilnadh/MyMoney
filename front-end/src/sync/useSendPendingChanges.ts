import { useCallback } from 'react'
import { RUNNERS } from './runners'
import { useSync } from './SyncProvider'

const money = RUNNERS.find((runner) => runner.name === 'money')!

/**
 * Gets every My Money change on this device to the server first, for things the server does with
 * the data. Resolves false when some couldn't be sent.
 */
export function useSendPendingChanges() {
  const { syncNow } = useSync()
  return useCallback(async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if ((await money.countPending()) === 0) return true
      // Returns at once when a sync is already running, hence the short waits.
      await syncNow('money')
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    return (await money.countPending()) === 0
  }, [syncNow])
}
