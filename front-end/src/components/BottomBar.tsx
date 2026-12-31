import { Fragment } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChefHat,
  House,
  PiggyBank,
  Plus,
  Receipt,
  Settings as SettingsIcon,
  ShoppingCart,
  Sun,
  User,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { PlateNavBadge } from '@/plate/NavBadge'
import { PlateAddButton } from '@/plate/PlateProvider'
import type { AppId } from './apps'

/** The four pages of each app. My Plate's + opens a sheet instead of a page. */
const BARS = {
  money: {
    label: 'My Money navigation',
    add: { to: '/money/expenses/new', label: 'Add expense' },
    tabs: [
      { to: '/money/home', label: 'Home', Icon: House },
      { to: '/money/transactions', label: 'Ledger', Icon: Receipt },
      { to: '/money/budgets', label: 'Budgets', Icon: PiggyBank },
      { to: '/money/settings', label: 'Settings', Icon: SettingsIcon },
    ],
  },
  food: {
    label: 'My Food navigation',
    add: { to: '/food/add', label: 'Add meal' },
    tabs: [
      { to: '/food/home', label: 'Home', Icon: House },
      { to: '/food/diary', label: 'Diary', Icon: BookOpen },
      { to: '/food/insights', label: 'Insights', Icon: ChartNoAxesColumnIncreasing },
      { to: '/food/profile', label: 'Profile', Icon: User },
    ],
  },
  plate: {
    label: 'My Plate navigation',
    add: null,
    // Today stays first: it's what MyPlate opens on. Ideas lives in the Plan header.
    tabs: [
      { to: '/plate/today', label: 'Today', Icon: Sun },
      { to: '/plate/plan', label: 'Plan', Icon: CalendarDays },
      { to: '/plate/cart', label: 'Cart', Icon: ShoppingCart },
      { to: '/plate/kitchens', label: 'Kitchens', Icon: ChefHat },
    ],
  },
}

/** Pages reached from a tab that live outside its path, so the tab stays current on them. */
const ALSO_UNDER: Record<string, string[]> = {
  '/money/transactions': ['/money/review'],
  '/money/settings': ['/money/categories/', '/money/groups', '/money/accounts/'],
}
const isUnder = (pathname: string, to: string) =>
  pathname === to ||
  pathname.startsWith(`${to}/`) ||
  (ALSO_UNDER[to] ?? []).some((prefix) => pathname.startsWith(prefix))

/** The bar at the bottom, the same in every app but for its pages and colour. */
export function BottomBar({ app }: { app: AppId }) {
  const { pathname } = useLocation()
  const { label, add, tabs } = BARS[app]
  return (
    <nav
      aria-label={label}
      data-bar={app}
      className="bottom-nav fixed inset-x-0 bottom-0 z-10 mx-auto grid w-full max-w-md grid-cols-5 items-center justify-items-center"
    >
      {tabs.map(({ to, label: name, Icon }, index) => (
        <Fragment key={to}>
          {index === 2 &&
            (add ? (
              <Link
                to={add.to}
                aria-label={add.label}
                aria-current={pathname === add.to ? 'page' : undefined}
                className={`gloss flex size-12 shrink-0 items-center justify-center rounded-full text-primary-foreground shadow-lg transition-transform active:scale-95 ${pathname === add.to ? 'ring-2 ring-white/70' : ''}`}
              >
                <Plus size={23} strokeWidth={2.5} />
              </Link>
            ) : (
              <PlateAddButton />
            ))}
          <Link
            to={to}
            aria-current={isUnder(pathname, to) ? 'page' : undefined}
            className={`flex w-16 max-w-full flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-medium whitespace-nowrap text-primary transition-colors ${
              isUnder(pathname, to) ? 'bg-primary/20 ring-1 ring-primary/30' : ''
            }`}
          >
            <span className="relative">
              <Icon size={21} className="text-primary" />
              {app === 'plate' && <PlateNavBadge to={to} />}
            </span>
            {name}
          </Link>
        </Fragment>
      ))}
    </nav>
  )
}
