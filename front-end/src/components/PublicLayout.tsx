import { Outlet } from 'react-router-dom'
import { useEntitlements } from '@/account/entitlements'
import { useAuth } from '@/auth/AuthContext'
import { NotificationsProvider } from '@/notifications/NotificationsProvider'
import { PlateProvider } from '@/plate/PlateProvider'
import { APPS, lastApp } from './apps'
import { BottomBar } from './BottomBar'
import { PullToRefresh } from './PullToRefresh'
import { PublicTopBar, TopBar } from './TopBar'

/**
 * The FAQ's pages, which anyone can read. Signed in, they sit between the bars of the app used
 * last; to everyone else the top bar shows only the name, and there is no bottom bar.
 */
export default function PublicLayout() {
  const { user, ready } = useAuth()
  const { has } = useEntitlements()
  const signedIn = ready && user !== null
  const last = lastApp()
  const app = signedIn && has(last) ? last : APPS[0].id
  const bottom = <BottomBar app={app} />
  return (
    <div data-app={app} className="mx-auto min-h-screen max-w-md">
      {signedIn ? (
        <NotificationsProvider>
          <TopBar app={app} />
        </NotificationsProvider>
      ) : (
        <PublicTopBar />
      )}
      <PullToRefresh
        className={`app-connected-surface min-h-[calc(100vh-var(--top-bar-height))] px-5 pt-2 pb-[var(--page-end)] ${
          signedIn ? '[--page-end:9.25rem]' : '[--page-end:4rem]'
        }`}
      >
        <Outlet />
      </PullToRefresh>
      {signedIn && (app === 'plate' ? <PlateProvider>{bottom}</PlateProvider> : bottom)}
    </div>
  )
}
