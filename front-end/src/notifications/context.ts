import { createContext, useContext, type ComponentType } from 'react'

export interface AppNotification {
  id: string
  app: 'money' | 'food' | 'plate'
  Icon: ComponentType<{ size?: number | string }>
  title: string
  text: string
  /** The screen where it can be dealt with; it stays until it is. */
  to: string
  /** Only for a reminder that goes away once tapped. */
  onOpen?: () => void
}

export const NotificationsContext = createContext<AppNotification[]>([])

/** What waits in every app the user has, for the bell and its panel. */
export const useNotifications = () => useContext(NotificationsContext)
