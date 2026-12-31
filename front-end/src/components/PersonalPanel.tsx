import type { ComponentType } from 'react'
import {
  ChevronRight,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  RefreshCw,
  UserCog,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PLAN_LABEL, ROLE_LABEL } from '@/account/membership'
import { useAuth } from '@/auth/AuthContext'
import { useMe } from '@/groups/hooks'
import { greeting } from '@/lib/greeting'
import { syncTitle } from '@/sync/describe'
import { useSync } from '@/sync/SyncProvider'
import { ProfilePicture } from './ProfilePicture'

/** Who is signed in and what is needed most. The rest is on the Personal page. */
export function PersonalPanel({ onLeave }: { onLeave: () => void }) {
  const { user, signOut } = useAuth()
  const me = useMe().data
  const sync = useSync()
  const syncing = sync.state === 'syncing'
  const firstName = user?.name?.trim().split(/\s+/)[0]
  const welcome = greeting()

  const row = (
    to: string,
    title: string,
    text: string,
    Icon: ComponentType<{ size?: number | string }>,
  ) => (
    <Link to={to} onClick={onLeave} className="notification">
      <span aria-hidden="true" className="notification-icon">
        <Icon size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug font-semibold">{title}</span>
        <span className="block text-xs text-[#b6b8c8]">{text}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-white/40" />
    </Link>
  )

  return (
    <div
      data-tile="personal"
      className="app-colors max-h-[calc(100dvh-var(--top-bar-height)-6rem)] space-y-2 overflow-y-auto px-3.5 pt-3 pb-4.5"
    >
      <div className="flex items-center gap-3 px-1 pb-2.5">
        <span className="top-bar-picture grid size-13 shrink-0 place-items-center overflow-hidden rounded-full">
          <ProfilePicture iconSize={26} />
        </span>
        <div className="min-w-0">
          <p className="text-xs text-[#b6b8c8]">
            {welcome.text} <span aria-hidden="true">{welcome.emoji}</span>
          </p>
          <h2 className="truncate text-lg leading-tight font-bold tracking-tight">
            {firstName ?? 'Welcome back'}
          </h2>
          {me && (
            <p className="text-xs text-(--tile-light)">
              {PLAN_LABEL[me.plan]} plan · {ROLE_LABEL[me.role]}
            </p>
          )}
        </div>
      </div>

      <div className="notification">
        <span
          aria-hidden="true"
          className={`notification-icon ${sync.state === 'error' ? 'text-destructive' : ''}`}
        >
          <RefreshCw size={20} className={syncing ? 'animate-spin' : ''} />
        </span>
        <span className="min-w-0 flex-1" aria-live="polite">
          <span className="block text-sm leading-snug font-semibold">{syncTitle(sync)}</span>
          <span className="block text-xs text-[#b6b8c8]">
            {sync.pending > 0
              ? `${sync.pending} pending`
              : sync.lastSyncedAt
                ? `Last synced ${new Date(sync.lastSyncedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
                : 'Not synced yet'}
          </span>
        </span>
        <button
          type="button"
          onClick={() => void sync.syncNow()}
          disabled={syncing || sync.state === 'offline'}
          className="h-9 shrink-0 rounded-xl bg-white/12 px-3.5 text-sm font-semibold disabled:opacity-50"
        >
          Sync
        </button>
      </div>

      {row('/personal', 'Full profile', 'AI assistants, devices, FAQ and more', UserCog)}
      {me?.role === 'owner' &&
        row('/personal/dashboard', 'Owner dashboard', 'Manage members and access', LayoutDashboard)}
      {row(
        '/personal/feedback',
        'Testimony & feedback',
        'Share feedback or a feature request',
        MessageSquareText,
      )}

      <button
        type="button"
        onClick={() => void signOut()}
        className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-[#ff8f9a] ring-1 ring-[#ff8f9a]/35 ring-inset"
      >
        <LogOut size={16} aria-hidden="true" />
        Sign out
      </button>
    </div>
  )
}
