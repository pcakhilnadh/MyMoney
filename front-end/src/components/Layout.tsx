import { Outlet, useLocation } from 'react-router-dom'
import type { AppId } from './apps'
import { BottomBar } from './BottomBar'
import { PullToRefresh } from './PullToRefresh'
import { TopBar } from './TopBar'

/** Every app's screens sit between the same two bars. The profile belongs to no app. */
export default function Layout({ app }: { app: AppId | 'shared' }) {
  const { pathname } = useLocation()
  const shared = app === 'shared'
  return (
    <div
      data-app={shared ? 'money' : app}
      data-food-home={pathname === '/food/home' || undefined}
      className="mx-auto min-h-screen max-w-md"
    >
      <TopBar app={shared ? null : app} />
      <PullToRefresh
        className={`app-connected-surface min-h-[calc(100vh-var(--top-bar-height))] px-5 pt-2 pb-[var(--page-end)] ${
          shared ? '[--page-end:1.25rem]' : '[--page-end:9.25rem]'
        }`}
      >
        <Outlet />
      </PullToRefresh>
      {!shared && <BottomBar app={app} />}
    </div>
  )
}
