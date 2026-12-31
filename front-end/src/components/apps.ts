import { Utensils, WalletCards } from 'lucide-react'
import { PlateIcon } from './PlateIcon'

export const APPS = [
  { id: 'money', label: 'My Money', about: 'Expenses', to: '/money/home', Icon: WalletCards },
  { id: 'food', label: 'My Food', about: 'Calories', to: '/food/home', Icon: Utensils },
  { id: 'plate', label: 'My Plate', about: 'Meal plan', to: '/plate/today', Icon: PlateIcon },
] as const

export type AppId = (typeof APPS)[number]['id']
