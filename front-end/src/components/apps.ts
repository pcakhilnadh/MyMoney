import { Utensils, WalletCards } from 'lucide-react'
import { PlateIcon } from './PlateIcon'

export const APPS = [
  { id: 'money', label: 'My Money', about: 'Expenses', to: '/money/home', Icon: WalletCards },
  { id: 'food', label: 'My Food', about: 'Calories', to: '/food/home', Icon: Utensils },
  { id: 'plate', label: 'My Plate', about: 'Meal plan', to: '/plate/today', Icon: PlateIcon },
] as const

export type AppId = (typeof APPS)[number]['id']

const LAST_APP = 'mytracker.last-app'

export function rememberApp(app: AppId) {
  try {
    sessionStorage.setItem(LAST_APP, app)
  } catch {
    // Only then the way home leads to My Money.
  }
}

/** The app used last in this tab, for screens that belong to none. */
export function lastApp(): AppId {
  try {
    const last = sessionStorage.getItem(LAST_APP)
    return (APPS.find(({ id }) => id === last) ?? APPS[0]).id
  } catch {
    return APPS[0].id
  }
}

export const lastHome = (): string => APPS.find(({ id }) => id === lastApp())!.to
