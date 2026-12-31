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

/** The home of the app used last in this tab, from a screen that belongs to none. */
export function lastHome(): string {
  try {
    const last = sessionStorage.getItem(LAST_APP)
    return (APPS.find(({ id }) => id === last) ?? APPS[0]).to
  } catch {
    return APPS[0].to
  }
}
