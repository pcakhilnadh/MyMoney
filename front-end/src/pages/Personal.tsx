import { PlateIcon } from '@/components/PlateIcon'
import { Link } from 'react-router-dom'
import {
  BadgeCheck,
  LayoutDashboard,
  MessageSquareText,
  Plug,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Utensils,
  WalletCards,
} from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { PLAN_LABEL, ROLE_LABEL } from '@/account/membership'
import { Button, Card, SectionTitle } from '@/components/kit'
import { useMe } from '@/groups/hooks'
import { ActiveSessions } from '@/components/ActiveSessions'
import { ConnectedAssistants } from '@/components/ConnectedAssistants'
import { AppVersion } from '@/components/AppVersion'
import { PendingChangesBanner } from '@/sync/PendingChangesBanner'
import { useSync } from '@/sync/SyncProvider'

const STATE = {
  idle: { label: 'Up to date', dot: 'bg-muted-foreground' },
  syncing: { label: 'Syncing…', dot: 'bg-primary animate-pulse' },
  offline: { label: 'Offline', dot: 'bg-muted-foreground' },
  error: { label: 'Error', dot: 'bg-destructive' },
} as const

const greeting = () => {
  const hour = new Date().getHours()
  if (hour < 12) return { text: 'Good morning', emoji: '🌅' }
  if (hour < 17) return { text: 'Good afternoon', emoji: '☀️' }
  return { text: 'Good evening', emoji: '🌙' }
}

export default function Personal() {
  const { user, signOut } = useAuth()
  const sync = useSync()
  const me = useMe().data
  const st = STATE[sync.state]
  const welcome = greeting()
  const firstName = user?.name?.trim().split(/\s+/)[0]
  const syncNeedsAttention = sync.state !== 'idle' || sync.pending > 0 || !sync.lastSyncedAt
  const syncLabel =
    sync.state === 'idle' && sync.pending > 0
      ? 'Changes waiting'
      : sync.state === 'idle' && !sync.lastSyncedAt
        ? 'Not synced'
        : st.label

  return (
    <div className="space-y-5 pb-28">
      <section className="cyber-greeting">
        <div className="cyber-greeting__grid" aria-hidden="true" />
        <div className="cyber-greeting__scan" aria-hidden="true" />
        <div className="relative min-w-0">
          <p className="cyber-greeting__eyebrow">
            <span className="cyber-greeting__pulse" aria-hidden="true" />
            {welcome.text}
            <span
              data-testid="personal-greeting-emoji"
              aria-hidden="true"
              className="cyber-greeting__emoji"
            >
              {welcome.emoji}
            </span>
          </p>
          <h1 className="cyber-greeting__name">{firstName ? `${firstName}!` : 'Welcome back!'}</h1>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/70">
            Your personal hub to track <span className="personal-theme-money">money</span>,{' '}
            <span className="personal-theme-food">food</span>, and{' '}
            <span className="personal-theme-plate">meals</span> — all in one place.
          </p>
          <div className="mt-4 flex flex-wrap gap-2" role="list" aria-label="Things you can track">
            <span className="cyber-feature" role="listitem">
              <WalletCards size={14} aria-hidden="true" /> Money
            </span>
            <span className="cyber-feature" role="listitem">
              <Utensils size={14} aria-hidden="true" /> Food
            </span>
            <span className="cyber-feature" role="listitem">
              <PlateIcon size={14} aria-hidden="true" /> Meals
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="px-1">
          <SectionTitle>Membership</SectionTitle>
        </div>
        <Card className="cyber-panel flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
            <BadgeCheck size={18} aria-hidden="true" />
          </span>
          <dl className="grid flex-1 grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-muted-foreground">Plan</dt>
              <dd data-testid="membership-plan" className="font-semibold">
                {me ? PLAN_LABEL[me.plan] : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Role</dt>
              <dd data-testid="membership-role" className="font-semibold">
                {me ? ROLE_LABEL[me.role] : '—'}
              </dd>
            </div>
          </dl>
        </Card>
      </section>

      <section className="space-y-2.5">
        <PendingChangesBanner />
        <div className="flex items-center justify-between px-1">
          <SectionTitle>Sync status</SectionTitle>
          <span
            data-testid="sync-state"
            aria-live="polite"
            className={`cyber-status cyber-status--${sync.state}`}
          >
            <span className={`size-1.5 rounded-full ${st.dot}`} />
            {syncLabel}
          </span>
        </div>
        <Card className="cyber-panel space-y-4">
          <div className="flex items-start gap-3">
            <span className={`cyber-sync-icon ${sync.state === 'syncing' ? 'is-syncing' : ''}`}>
              <RefreshCw size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">
                {sync.state === 'syncing'
                  ? 'Syncing your data'
                  : sync.state === 'offline'
                    ? 'You’re offline'
                    : sync.state === 'error'
                      ? 'Sync needs attention'
                      : sync.pending > 0
                        ? 'Changes waiting to sync'
                        : !sync.lastSyncedAt
                          ? 'Sync your data'
                          : 'Everything is up to date'}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {sync.state === 'syncing'
                  ? 'Your latest updates are being synced across your devices.'
                  : sync.state === 'offline'
                    ? 'Reconnect to sync your latest updates across devices.'
                    : sync.state === 'error'
                      ? 'We couldn’t sync your latest updates. Try again when you’re ready.'
                      : sync.pending > 0 || !sync.lastSyncedAt
                        ? 'Sync now to back up your latest changes.'
                        : 'Your money, food, and meal data is backed up.'}
              </p>
            </div>
          </div>
          <div className="cyber-sync-details">
            <span>{sync.pending} pending</span>
            <span className="cyber-sync-details__divider" aria-hidden="true" />
            <span>
              {sync.lastSyncedAt
                ? `Last synced ${new Date(sync.lastSyncedAt).toLocaleString()}`
                : 'Not synced yet'}
            </span>
          </div>
          {sync.error && <div className="text-sm text-destructive">{sync.error}</div>}
          <Button
            variant="outline"
            className="cyber-sync-button w-full"
            onClick={() => void sync.syncNow()}
            disabled={sync.state === 'syncing' || sync.state === 'offline'}
          >
            <RefreshCw
              size={15}
              className={sync.state === 'syncing' ? 'animate-spin' : ''}
              aria-hidden="true"
            />
            {sync.state === 'syncing' ? 'Syncing…' : syncNeedsAttention ? 'Sync now' : 'Sync again'}
          </Button>
        </Card>
      </section>

      <ConnectedAssistants />

      <ActiveSessions />

      {me?.role === 'owner' && (
        <Link
          to="/personal/dashboard"
          className="cyber-panel surface flex items-center gap-3 rounded-card px-4 py-3"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
            <LayoutDashboard size={18} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Owner dashboard</span>
            <span className="block text-xs text-muted-foreground">Manage members and access</span>
          </span>
        </Link>
      )}

      <Link
        to="/personal/feedback"
        className="cyber-panel surface flex items-center gap-3 rounded-card px-4 py-3"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
          <MessageSquareText size={18} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Testimony &amp; feedback</span>
          <span className="block text-xs text-muted-foreground">
            Share feedback, a testimony or a feature request
          </span>
        </span>
      </Link>

      <section className="space-y-2.5">
        <div className="px-1">
          <SectionTitle>MCP Connector</SectionTitle>
        </div>
        <Card className="cyber-panel p-0">
          <Link to="/mcp" className="flex items-center gap-3 px-4 py-3">
            <Plug size={18} className="shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Connect an AI assistant</span>
              <span className="block text-xs text-muted-foreground">
                Steps for Claude, ChatGPT, Muse and others
              </span>
            </span>
          </Link>
        </Card>
      </section>

      <section className="space-y-2.5">
        <div className="px-1">
          <SectionTitle>Privacy</SectionTitle>
        </div>
        <Card className="cyber-panel divide-y divide-border/60 p-0">
          <Link to="/privacy" className="flex items-center gap-3 px-4 py-3">
            <ShieldCheck size={18} className="shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1 font-medium">Privacy policy</span>
          </Link>
          <Link to="/delete-account" className="flex items-center gap-3 px-4 py-3">
            <Trash2 size={18} className="shrink-0 text-destructive" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Delete my account</span>
              <span className="block text-xs text-muted-foreground">
                Ask for your account and all its data to be deleted
              </span>
            </span>
          </Link>
        </Card>
      </section>

      <AppVersion />

      <div className="personal-fixed-action">
        <Button variant="outline" className="cyber-signout w-full" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  )
}
