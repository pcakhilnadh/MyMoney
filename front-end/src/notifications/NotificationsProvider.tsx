import type { ReactNode } from 'react'
import { useEntitlements } from '@/account/entitlements'
import { NotificationsContext } from './context'
import {
  useFoodNotifications,
  useMoneyNotifications,
  useNow,
  usePlateNotifications,
} from './sources'

/** Collects what every app has to tell, whichever app is open. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { has } = useEntitlements()
  const now = useNow()
  const found = [
    ...useMoneyNotifications(now),
    ...useFoodNotifications(now),
    ...usePlateNotifications(now),
  ]
  return (
    <NotificationsContext value={found.filter(({ app }) => has(app))}>
      {children}
    </NotificationsContext>
  )
}
