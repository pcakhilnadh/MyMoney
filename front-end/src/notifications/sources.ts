/** What each app has to tell. All of it is read from this device, so it works offline. */
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ChartPie,
  ChefHat,
  CreditCard,
  Flame,
  PiggyBank,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { accountsRepo, budgetsRepo, duePaymentsRepo, transactionsRepo } from '@/db/repos'
import { assistantMeals } from '@/food/assistantMeals'
import { foodDb } from '@/food/db'
import { dateKey, streaks } from '@/food/diary'
import { useInvitations } from '@/groups/hooks'
import { dueAlerts, hasDueDate } from '@/lib/accounts'
import { missingBudgetStep } from '@/lib/budget'
import { formatMinor } from '@/lib/money'
import { useCurrency } from '@/money/CurrencyContext'
import { addDays, todayKey } from '@/plate/dates'
import { useInvites, useMe, usePeople, useSettings } from '@/plate/hooks'
import { prepChecklist, prepProgress } from '@/plate/logic'
import { plateDb } from '@/plate/store'
import { announcement } from '@/review/announce'
import { checkForSuggestions } from '@/review/api'
import { unansweredSuggestions } from '@/review/store'
import { useSync } from '@/sync/SyncProvider'
import type { AppNotification } from './context'

const counted = (count: number, thing: string) => `${count} ${thing}${count === 1 ? '' : 's'}`

/** The time, kept current to the minute. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** The steps to a working budget, one at a time. Each stays until it is done. */
const BUDGET_STEPS = {
  total: {
    id: 'set-budget',
    Icon: PiggyBank,
    title: 'Set your monthly budget',
    text: 'See what is safe to spend each day',
    to: '/money/budgets/edit?total=1',
  },
  allocation: {
    id: 'allocate-budget',
    Icon: ChartPie,
    title: 'Allocate your budget',
    text: 'Give at least one category its share',
    to: '/money/budgets/allocate',
  },
} as const

/** Suggestions from AI assistants, payments due within a week, invitations to groups, and a budget
 * that isn't set up yet. */
export function useMoneyNotifications(now: Date): AppNotification[] {
  const { currency } = useCurrency()
  const { pathname } = useLocation()
  const suggestions = useLiveQuery(unansweredSuggestions, []) ?? []
  const invitations = useInvitations() ?? []
  const day = dateKey(now)
  const dues =
    useLiveQuery(async () => {
      const accounts = (await accountsRepo.list()).filter(
        (account) => hasDueDate(account) && account.payment_due_day,
      )
      if (accounts.length === 0) return []
      const [payments, txs] = await Promise.all([duePaymentsRepo.list(), transactionsRepo.list()])
      return dueAlerts(accounts, payments, txs, new Date())
    }, [day]) ?? []

  // Before the first sync a new phone is empty, also for someone who has a budget.
  const synced = !!useSync().apps.find(({ name }) => name === 'money')?.lastSyncedAt
  const budgetStep = useLiveQuery(
    async () => (synced ? missingBudgetStep(await budgetsRepo.list()) : null),
    [synced],
  )

  useEffect(checkForSuggestions, [pathname])

  const found: AppNotification[] = dues.map(({ account, dueDate, daysLeft, amount }) => ({
    id: `due:${account.id}:${dueDate}`,
    app: 'money',
    Icon: CreditCard,
    title: `${account.name} payment due`,
    text: `${formatMinor(amount, currency)} · ${daysLeft <= 0 ? 'today' : `in ${counted(daysLeft, 'day')}`}`,
    to: '/money/home#payments',
  }))
  if (suggestions.length > 0)
    found.unshift({
      id: 'suggestions',
      app: 'money',
      Icon: Sparkles,
      ...announcement(suggestions),
      to: '/money/review',
    })
  for (const group of invitations)
    found.push({
      id: `group:${group.id}`,
      app: 'money',
      Icon: Users,
      title: `Join ${group.name}?`,
      text: 'You’re invited to this group',
      to: '/money/groups',
    })
  if (budgetStep) found.push({ ...BUDGET_STEPS[budgetStep], app: 'money' })
  return found
}

const STREAK_FROM_HOUR = 18

/** Meals an AI assistant logged, and in the evening a streak that ends today without a meal. */
export function useFoodNotifications(now: Date): AppNotification[] {
  const entries = useLiveQuery(
    () => foodDb.meal_logs.where('status').notEqual('deleted').toArray(),
    [],
  )
  const seen = useLiveQuery(
    async () => new Set(await foodDb.seen_meals.toCollection().primaryKeys()),
  )
  const found: AppNotification[] =
    entries && seen
      ? assistantMeals(entries, seen, now).map((meal) => ({ ...meal, app: 'food', Icon: Sparkles }))
      : []
  const { current } = streaks(entries ?? [], now)
  const today = dateKey(now)
  const reminder = `streak:${today}`
  const loggedToday = entries?.some((entry) => entry.entry_date === today)
  const due = current > 0 && !loggedToday && now.getHours() >= STREAK_FROM_HOUR
  if (due && seen && !seen.has(reminder))
    found.push({
      id: 'streak',
      app: 'food',
      Icon: Flame,
      title: `Keep your ${current} day streak`,
      text: 'No meal logged today yet',
      to: '/food/add',
      // Just a nudge: one tap is enough, until the next evening.
      onOpen: () => {
        foodDb.seen_meals
          .put({ id: reminder })
          .catch((error: unknown) => console.error('Unable to note the streak as seen', error))
      },
    })
  return found
}

/** Invitations to kitchens, and the evening reminder of what is still open for tomorrow. */
export function usePlateNotifications(now: Date): AppNotification[] {
  const me = useMe()
  const { nameOf } = usePeople()
  const settings = useSettings().data
  const invites = useInvites().data ?? []
  const tomorrow = addDays(todayKey(), 1)
  const meals = useLiveQuery(
    () => plateDb.meals.where('meal_date').equals(tomorrow).toArray(),
    [tomorrow],
  )
  const found: AppNotification[] = invites.map((invite) => ({
    id: `kitchen:${invite.id}`,
    app: 'plate',
    Icon: UserPlus,
    title: `Join ${invite.kitchen_emoji} ${invite.kitchen_name}?`,
    text: `${nameOf(invite.invited_by)} invited you to this kitchen`,
    to: '/plate/kitchens',
  }))
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const { open } = prepProgress(prepChecklist(meals ?? [], tomorrow, me))
  if (settings?.reminder_enabled && time >= settings.reminder_time && open > 0)
    found.push({
      id: 'prep',
      app: 'plate',
      Icon: ChefHat,
      title: 'Prep for tomorrow',
      text: `${counted(open, 'thing')} still to do`,
      to: '/plate/today',
    })
  return found
}
