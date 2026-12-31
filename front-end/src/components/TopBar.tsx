import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, ChevronDown, User } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useEntitlements } from '@/account/entitlements'
import { useNotifications } from '@/notifications/context'
import { APPS, type AppId } from './apps'
import { NotificationPanel } from './NotificationPanel'
import { PersonalPanel } from './PersonalPanel'
import { ProfilePicture } from './ProfilePicture'

const LAST_APP = 'mytracker.last-app'
const lastApp = () => {
  try {
    return sessionStorage.getItem(LAST_APP)
  } catch {
    return null
  }
}
const rememberApp = (app: AppId) => {
  try {
    sessionStorage.setItem(LAST_APP, app)
  } catch {
    // Only then it leads to My Money.
  }
}

type Panel = 'apps' | 'notifications' | 'personal'

/** Android's Back button closes what a CloseWatcher watches. Not every browser has it. */
type CloseWatcher = EventTarget & { destroy: () => void }
const watchClose = () => {
  const Watcher = (window as { CloseWatcher?: new () => CloseWatcher }).CloseWatcher
  return Watcher ? new Watcher() : null
}

/**
 * The app's name, the app in use, notifications and the profile, in the colour of the app in use.
 * The bar opens downwards: from the app in use to switch to another, from the bell to what
 * waits, and from the picture to the profile.
 */
export function TopBar({ app }: { app: AppId | null }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { has } = useEntitlements()
  const apps = APPS.filter(({ id }) => has(id))
  const waiting = useNotifications().length
  const [open, setOpen] = useState<Panel | null>(null)
  const surface = useRef<HTMLDivElement>(null)
  const current = apps.find(({ id }) => id === app)
  const { label, Icon } = current ?? { label: 'Personal', Icon: User }

  // The name leads to the home of the app in use, or from the profile, of the one used last.
  const home = (current ?? apps.find(({ id }) => id === lastApp()) ?? APPS[0]).to

  useEffect(() => {
    if (app) rememberApp(app)
  }, [app])
  useEffect(() => setOpen(null), [pathname])
  useEffect(() => {
    if (!open) return
    const close = () => {
      const opened = document.getElementById(`top-bar-${open}`)
      if (opened?.contains(document.activeElement))
        surface.current?.querySelector<HTMLElement>(`[aria-controls="top-bar-${open}"]`)?.focus()
      setOpen(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const watcher = watchClose()
    watcher?.addEventListener('close', close)
    document.addEventListener('keydown', onKey)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      watcher?.destroy()
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [open])

  const toggle = (panel: Panel) => setOpen(open === panel ? null : panel)
  const close = () => setOpen(null)
  const go = (to: string) => {
    close()
    void navigate(to)
  }

  return (
    <header data-top={app ?? 'personal'} className="top-bar relative z-40">
      <div
        aria-hidden="true"
        onClick={close}
        className={`fixed inset-0 bg-black/70 transition-opacity duration-300 ${open ? '' : 'pointer-events-none opacity-0'}`}
      />
      <div
        ref={surface}
        className={`top-bar-surface absolute inset-x-0 top-0 overflow-hidden ${open ? 'rounded-b-[26px]' : ''}`}
      >
        <div className="top-bar-row flex items-center">
          <Link
            to={home}
            onClick={close}
            className="top-bar-brand flex items-center rounded-lg font-bold tracking-tight"
          >
            <img src="/icon.svg" alt="" className="rounded-lg" />
            MyTracker
          </Link>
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
          <PersonalPanel onLeave={close} />
        </Fold>
      </div>
    </header>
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
  // Nothing is made or fetched for it before it is first opened.
  const [used, setUsed] = useState(false)
  if (open && !used) setUsed(true)
  return (
    <div
      id={id}
      role="group"
      aria-label={label}
      inert={!open}
      className={`top-bar-fold grid ${open ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr] opacity-0'}`}
    >
      <div className="min-h-0 overflow-hidden">{used && children}</div>
    </div>
  )
}
