import {
  ArrowLeftRight,
  Banknote,
  Bus,
  Clapperboard,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  Plane,
  ReceiptText,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  Tag,
  TrendingUp,
  Utensils,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { TransactionType } from '@/db/types'

/**
 * Each category's icon and its one colour, the same on every screen. The first match wins. Covers
 * the default categories and names people commonly add.
 */
const LOOKS: [RegExp, LucideIcon, string][] = [
  [/food|dining|grocer|restaurant/i, Utensils, '#e8854f'],
  [/shopping|clothes/i, ShoppingBag, '#b58cf0'],
  [/entertain|movie/i, Clapperboard, '#56b9cf'],
  [/subscription/i, Repeat, '#8b93f2'],
  [/health|wellness|care/i, HeartPulse, '#e276a0'],
  [/transport|fuel|commute/i, Bus, '#d9a23a'],
  [/travel|trip/i, Plane, '#45c4b0'],
  [/hous|rent|home/i, House, '#5b9bf0'],
  [/bill|utilit/i, ReceiptText, '#3fb489'],
  [/repair|maintenance/i, Wrench, '#c29b6d'],
  [/invest|profit|saving/i, TrendingUp, '#7ccf6a'],
  [/loan|emi\b|pension|business|salary/i, Landmark, '#d08a9c'],
  [/education|development/i, GraduationCap, '#86b4e8'],
  [/donation|gift/i, Gift, '#f08a80'],
  [/insurance|charges/i, ShieldCheck, '#a9b565'],
  [/refund|reimburse/i, Banknote, '#5fd0a0'],
]

export function categoryIcon(name: string | undefined, type: TransactionType): LucideIcon {
  if (type === 'transfer') return ArrowLeftRight
  return LOOKS.find(([pattern]) => pattern.test(name ?? ''))?.[1] ?? Tag
}

/** For what has no colour of its own. */
export const OTHER_COLOR = '#8790ad'

export function categoryColor(name: string | undefined, type: TransactionType = 'expense'): string {
  if (type === 'transfer') return 'var(--money-moved)'
  if (type === 'income' || type === 'refund') return 'var(--positive)'
  return LOOKS.find(([pattern]) => pattern.test(name ?? ''))?.[2] ?? OTHER_COLOR
}
