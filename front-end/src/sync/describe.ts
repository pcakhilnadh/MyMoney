import type { SyncStatus } from './SyncProvider'

type Sync = Pick<SyncStatus, 'state' | 'pending' | 'lastSyncedAt' | 'error'>

/** What browsers call a request that got no answer. */
const NO_ANSWER = /Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?/

/** The state of the sync in a few words. */
export function syncTitle(sync: Sync): string {
  if (sync.state === 'syncing') return 'Syncing your data'
  if (sync.state === 'offline') return 'You’re offline'
  if (sync.state === 'error') return 'Sync needs attention'
  if (sync.pending > 0) return 'Changes waiting to sync'
  return sync.lastSyncedAt ? 'Everything is up to date' : 'Sync your data'
}

/** What that means: what still waits, or when it last worked. */
export function syncText(sync: Sync): string {
  const waiting =
    sync.pending > 0 &&
    `${sync.pending} ${sync.pending === 1 ? 'change is' : 'changes are'} waiting.`
  if (sync.state === 'offline')
    return [waiting, 'Reconnect to sync your data.'].filter(Boolean).join(' ')
  if (sync.state === 'error')
    return [waiting, sync.error?.replace(NO_ANSWER, 'Couldn’t reach the server')]
      .filter(Boolean)
      .join(' ')
  if (waiting) return waiting
  if (!sync.lastSyncedAt) return 'Not synced yet'
  const when = new Date(sync.lastSyncedAt).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
  return `Last synced ${when}`
}
