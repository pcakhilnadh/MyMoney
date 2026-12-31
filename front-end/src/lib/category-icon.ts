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

/** The first match wins. Covers the default categories and names people commonly add. */
const ICONS: [RegExp, LucideIcon][] = [
  [/food|dining|grocer|restaurant/i, Utensils],
  [/shopping|clothes/i, ShoppingBag],
  [/entertain|movie/i, Clapperboard],
  [/subscription/i, Repeat],
  [/health|wellness|care/i, HeartPulse],
  [/transport|fuel|commute/i, Bus],
  [/travel|trip/i, Plane],
  [/hous|rent|home/i, House],
  [/bill|utilit/i, ReceiptText],
  [/repair|maintenance/i, Wrench],
  [/invest|profit|saving/i, TrendingUp],
  [/loan|emi\b|pension|business|salary/i, Landmark],
  [/education|development/i, GraduationCap],
  [/donation|gift/i, Gift],
  [/insurance|charges/i, ShieldCheck],
  [/refund|reimburse/i, Banknote],
]

export function categoryIcon(name: string | undefined, type: TransactionType): LucideIcon {
  if (type === 'transfer') return ArrowLeftRight
  return ICONS.find(([pattern]) => pattern.test(name ?? ''))?.[1] ?? Tag
}
