import type { SyncStatus } from './SyncProvider'

/** The state of the sync in a few words. */
export function syncTitle(sync: Pick<SyncStatus, 'state' | 'pending' | 'lastSyncedAt'>): string {
  if (sync.state === 'syncing') return 'Syncing your data'
  if (sync.state === 'offline') return 'You’re offline'
  if (sync.state === 'error') return 'Sync needs attention'
  if (sync.pending > 0) return 'Changes waiting to sync'
  return sync.lastSyncedAt ? 'Everything is up to date' : 'Sync your data'
}
