import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, ChevronDown, ChevronUp, User } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useEntitlements } from '@/account/entitlements'
import { useNotifications } from '@/notifications/context'
import { APPS, lastHome, rememberApp, type AppId } from './apps'
import { NotificationPanel } from './NotificationPanel'
import { PersonalPanel } from './PersonalPanel'
import { ProfilePicture } from './ProfilePicture'
import { useSwipeShut } from './useSwipeShut'

type Panel = 'apps' | 'notifications' | 'personal'

/** Android's Back button closes what a CloseWatcher watches. Not every browser has it. */
type CloseWatcher = EventTarget & { destroy: () => void }
const watchClose = () => {
  const Watcher = (window as { CloseWatcher?: new () => CloseWatcher }).CloseWatcher
  return Watcher ? new Watcher() : null
}

/** A confirmation or sheet on top is the one to close, not the panel below it. */
const dialogOpen = () => document.querySelector('[role="alertdialog"], [role="dialog"]') !== null

/** Notes on this entry of the history whether coming back to it opens the profile again. */
const noteProfile = (open: boolean) => {
  const entry = window.history.state as { usr?: object } | null
  const usr = { ...entry?.usr, panel: open ? 'personal' : undefined }
  window.history.replaceState({ ...entry, usr }, '')
}

/**
 * The app's name, the app in use, notifications and the profile, in the colour of the app in use.
 * The bar opens downwards: from the app in use to switch to another, from the bell to what
 * waits, and from the picture to the profile. A swipe up, or the handle at the end, closes it.
 */
export function TopBar({ app }: { app: AppId | null }) {
  const navigate = useNavigate()
  const { pathname, key, state } = useLocation()
  const { has } = useEntitlements()
  const apps = APPS.filter(({ id }) => has(id))
  const waiting = useNotifications().length
  const [open, setOpen] = useState<Panel | null>(null)
  const bar = useRef<HTMLElement>(null)
  const current = apps.find(({ id }) => id === app)
  const { label, Icon } = current ?? { label: 'Personal', Icon: User }

  // The name leads to the home of the app in use, or from the profile, of the one used last.
  const home = current?.to ?? lastHome()

  useEffect(() => {
    if (app) rememberApp(app)
  }, [app])
  const reopens = (state as { panel?: string } | null)?.panel === 'personal'
  useEffect(() => {
    setOpen(reopens ? 'personal' : null)
    if (reopens) noteProfile(false)
    // Each entry decides once, when it is arrived at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pathname])
  /** Closes the panel, and hands the focus in it back to the button that opened it. */
  const shut = useCallback(() => {
    const opener = bar.current?.querySelector<HTMLElement>('[aria-controls][aria-expanded="true"]')
    const focused = document.activeElement
    if (bar.current?.contains(focused) && !focused?.closest('.top-bar-row')) opener?.focus()
    setOpen(null)
  }, [])
  const pushed = useSwipeShut(bar, open && `top-bar-${open}`, shut)
  useEffect(() => {
    if (!open) return
    // Escape reaches the watcher only after it closed the dialog it was for.
    let forDialog = false
    const beforeKey = () => {
      forDialog = dialogOpen()
      setTimeout(() => (forDialog = false), 100)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !forDialog) shut()
    }
    let watcher: CloseWatcher | null = null
    const watch = () => {
      watcher = watchClose()
      watcher?.addEventListener('close', () => (forDialog || dialogOpen() ? watch() : shut()))
    }
    watch()
    window.addEventListener('keydown', beforeKey, true)
    document.addEventListener('keydown', onKey)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      watcher?.destroy()
      window.removeEventListener('keydown', beforeKey, true)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [open, shut])

  const toggle = (panel: Panel) => setOpen(open === panel ? null : panel)
  const close = () => setOpen(null)
  const go = (to: string) => {
    close()
    void navigate(to)
  }

  return (
    <header
      ref={bar}
      data-top={app ?? 'personal'}
      data-open={open ?? undefined}
      className="top-bar relative z-40"
    >
      <div aria-hidden="true" onClick={close} className="top-bar-shade fixed inset-0" />
      <div className="top-bar-surface fixed inset-x-0 top-0 mx-auto max-w-md overflow-hidden">
        <div className="top-bar-row flex items-center">
          <Brand to={home} onClick={close} />
          {apps.length > 1 ? (
            <button
              type="button"
              aria-label={`${label}, switch app`}
              aria-expanded={open === 'apps'}
              aria-controls="top-bar-apps"
              onClick={() => toggle('apps')}
              className="top-bar-app"
            >
              <Icon size={15} aria-hidden="true" />
              {label}
              <ChevronDown
                size={15}
                strokeWidth={2.4}
                aria-hidden="true"
                className={`top-bar-chevron transition-transform duration-300 ${open === 'apps' ? 'rotate-180' : ''}`}
              />
            </button>
          ) : (
            // Nothing to switch to, but it leads back from the profile.
            apps.map(({ id, to, ...only }) => (
              <Link key={id} to={to} className="top-bar-app">
                <only.Icon size={15} aria-hidden="true" />
                {only.label}
              </Link>
            ))
          )}
          <button
            type="button"
            aria-label="Your profile"
            aria-expanded={open === 'personal'}
            aria-controls="top-bar-personal"
            onClick={() => toggle('personal')}
            className="top-bar-profile ml-auto grid h-11 shrink-0 place-items-center"
          >
            <span className="top-bar-picture grid size-8 place-items-center overflow-hidden rounded-full">
              <ProfilePicture iconSize={18} />
            </span>
          </button>
          <button
            type="button"
            aria-label={waiting ? `Notifications, ${waiting} waiting` : 'Notifications'}
            aria-expanded={open === 'notifications'}
            aria-controls="top-bar-notifications"
            onClick={() => toggle('notifications')}
            className="top-bar-bell relative grid h-11 shrink-0 place-items-center rounded-xl"
          >
            <Bell size={23} aria-hidden="true" />
            {waiting > 0 && (
              <span aria-hidden="true" className="top-bar-count">
                {waiting > 9 ? '9+' : waiting}
              </span>
            )}
          </button>
        </div>
        <Fold id="top-bar-apps" label="App selector" open={open === 'apps'}>
          <div className="space-y-2.5 px-3.5 pt-1.5 pb-4.5">
            <div
              className="grid gap-2.5"
              style={{ gridTemplateColumns: `repeat(${apps.length}, minmax(0, 1fr))` }}
            >
              {apps.map(({ id, about, to, ...tile }) => (
                <button
                  key={id}
                  type="button"
                  data-tile={id}
                  aria-current={id === app ? 'true' : undefined}
                  onClick={() => go(to)}
                  className="app-colors app-tile flex-col gap-2 px-1 pt-4 pb-3"
                >
                  <span className="app-tile-icon size-[50px] rounded-[17px]">
                    <tile.Icon size={25} aria-hidden="true" />
                  </span>
                  <span className="text-sm leading-tight font-bold">{tile.label}</span>
                  <span className="app-tile-about text-[11px] leading-tight">{about}</span>
                </button>
              ))}
            </div>
          </div>
        </Fold>
        <Fold id="top-bar-notifications" label="Notifications" open={open === 'notifications'}>
          <NotificationPanel onLeave={close} />
        </Fold>
        <Fold id="top-bar-personal" label="Personal" open={open === 'personal'}>
          <PersonalPanel onLeave={() => noteProfile(true)} />
        </Fold>
        {/* Rides on the panel's edge: pushed up, or tapped. */}
        <button
          type="button"
          aria-label="Close panel"
          inert={!open}
          onClick={() => {
            if (!pushed.current) shut()
          }}
          className="top-bar-handle"
        >
          <span aria-hidden="true" />
          <ChevronUp size={18} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}

/** The bar for someone who is not signed in: only the name, which leads to signing in. */
export function PublicTopBar() {
  return (
    <header data-top="money" className="top-bar relative z-40">
      <div className="top-bar-surface fixed inset-x-0 top-0 mx-auto max-w-md">
        <div className="top-bar-row flex items-center">
          <Brand to="/" />
        </div>
      </div>
    </header>
  )
}

function Brand({ to, onClick }: { to: string; onClick?: () => void }) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className="top-bar-brand flex items-center rounded-lg font-bold tracking-tight"
    >
      <img src="/icon.svg" alt="" className="rounded-lg" />
      MyTracker
    </Link>
  )
}

/** A part of the bar that opens downwards. */
function Fold({
  id,
  label,
  open,
  children,
}: {
  id: string
  label: string
  open: boolean
  children: ReactNode
}) {
  // Its contents exist only while it is open, and until it has folded up.
  const [filled, setFilled] = useState(open)
  if (open && !filled) setFilled(true)
  useEffect(() => {
    if (open) return
    const timer = setTimeout(() => setFilled(false), 400)
    return () => clearTimeout(timer)
  }, [open])
  return (
    <div
      id={id}
      role="group"
      aria-label={label}
      inert={!open}
      data-open={open || undefined}
      className="top-bar-fold"
    >
      <div className="min-h-0">{filled && children}</div>
    </div>
  )
}
