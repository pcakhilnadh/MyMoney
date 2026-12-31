import type { ReactNode } from 'react'
import {
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Plug,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { useEntitlements } from '@/account/entitlements'
import { PLAN_LABEL, ROLE_LABEL } from '@/account/membership'
import { useAuth } from '@/auth/AuthContext'
import { useMe } from '@/groups/hooks'
import { greeting } from '@/lib/greeting'
import { syncText, syncTitle } from '@/sync/describe'
import { useSync } from '@/sync/SyncProvider'
import { ActiveSessions } from './ActiveSessions'
import { AppVersion } from './AppVersion'
import { ConnectedAssistants } from './ConnectedAssistants'
import { PanelRow } from './PanelRow'
import { ProfilePicture } from './ProfilePicture'

/** Everything about the account, down to the bottom of the screen, where Sign out stays put. */
export function PersonalPanel({ onLeave }: { onLeave: () => void }) {
  const { user, signOut } = useAuth()
  const me = useMe().data
  // Remembered from the last answer, so it is there offline too.
  const { role } = useEntitlements()
  const membership = [me && `${PLAN_LABEL[me.plan]} plan`, role && ROLE_LABEL[role]]
  const firstName = user?.name?.trim().split(/\s+/)[0]
  const welcome = greeting()

  return (
    <div
      data-tile="personal"
      className="app-colors flex h-[calc(100dvh-var(--top-bar-height))] flex-col"
    >
      <div className="panel-scroll min-h-0 flex-1 space-y-5 px-3.5 pt-3 pb-[calc(1.25rem+var(--update-space,0rem))]">
        <div className="flex items-center gap-3 px-1">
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
            <p className="text-xs text-(--tile-light)">{membership.filter(Boolean).join(' · ')}</p>
          </div>
        </div>

        <SyncRow />
        <ConnectedAssistants />
        <ActiveSessions />

        <div className="space-y-2">
          {role === 'owner' && (
            <PanelRow
              to="/personal/dashboard"
              Icon={LayoutDashboard}
              title="Owner dashboard"
              text="Manage members and access"
              onClick={onLeave}
            />
          )}
          <PanelRow
            to="/personal/feedback"
            Icon={MessageSquareText}
            title="Testimony & feedback"
            text="Share feedback, a testimony or a feature request"
            onClick={onLeave}
          />
        </div>

        <PanelSection title="FAQ">
          <PanelRow
            to="/mcp"
            Icon={Plug}
            title="Connect an AI assistant"
            text="Steps for Claude, ChatGPT, Muse and others"
            onClick={onLeave}
          />
          <PanelRow
            to="/privacy"
            Icon={ShieldCheck}
            title="Privacy policy"
            text="What is stored, and who can see it"
            onClick={onLeave}
          />
          <PanelRow
            to="/delete-account"
            Icon={Trash2}
            title="Delete my account"
            text="Ask for your account and all its data to be deleted"
            onClick={onLeave}
          />
        </PanelSection>

        <AppVersion />
      </div>

      <div className="border-t border-white/10 px-3.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-[#ff8f9a] ring-1 ring-[#ff8f9a]/35 ring-inset"
        >
          <LogOut size={16} aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  )
}

function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="px-1 text-xs font-semibold text-(--tile-light)">{title}</h3>
      {children}
    </section>
  )
}

function SyncRow() {
  const sync = useSync()
  const syncing = sync.state === 'syncing'
  return (
    <section aria-label="Sync status" className="notification">
      <span
        aria-hidden="true"
        className={`notification-icon ${sync.state === 'error' ? 'text-[#ff8f9a]' : ''}`}
      >
        <RefreshCw size={20} className={syncing ? 'animate-spin motion-reduce:animate-none' : ''} />
      </span>
      <div role="status" className="min-w-0 flex-1">
        <p data-testid="sync-state" className="text-sm leading-snug font-semibold">
          {syncTitle(sync)}
        </p>
        <p className="text-xs break-words text-[#b6b8c8]">{syncText(sync)}</p>
      </div>
      <button
        type="button"
        onClick={() => void sync.syncNow()}
        disabled={syncing || sync.state === 'offline'}
        className="panel-button w-22"
      >
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>
    </section>
  )
}
