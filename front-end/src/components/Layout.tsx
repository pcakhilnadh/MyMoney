import { Outlet, useLocation } from 'react-router-dom'
import type { AppId } from './apps'
import { BottomBar } from './BottomBar'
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
      <main
        className={`min-h-[calc(100vh-var(--top-bar-height))] space-y-5 px-5 pt-2 ${
          shared ? 'bg-card pb-5' : 'app-connected-surface pb-[calc(8rem+1.25rem)]'
        }`}
      >
        <Outlet />
      </main>
      {!shared && <BottomBar app={app} />}
    </div>
  )
}
