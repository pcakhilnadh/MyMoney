/** Meals an AI assistant logged. They count at once; the bell only points to them. */
import { useEffect } from 'react'
import type { MealLog } from '@/db/types'
import { foodDb } from './db'
import { display, total } from './diary'

/** Older ones aren't news, such as on a device that has just signed in. */
const NEWS_FOR_DAYS = 7

export interface AssistantMeal {
  id: string
  title: string
  text: string
  to: string
}

/** One message for each meal with foods not yet seen in the diary, newest first. */
export function assistantMeals(
  entries: MealLog[],
  seen: ReadonlySet<string>,
  now: Date,
): AssistantMeal[] {
  const since = new Date(now.getTime() - NEWS_FOR_DAYS * 86_400_000)
  const meals = new Map<string, MealLog[]>()
  const news = entries
    .filter((entry) => entry.added_by && !seen.has(entry.id) && new Date(entry.created_at) > since)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  for (const entry of news) {
    const key = `${entry.entry_date}:${entry.meal}`
    meals.set(key, [...(meals.get(key) ?? []), entry])
  }
  return [...meals].map(([key, items]) => {
    const [{ entry_date, meal }] = items
    const sources = new Set(items.map((item) => item.added_by))
    const who = sources.size === 1 ? items[0].added_by : 'your AI assistants'
    const names = items.slice(0, 2).map((item) => item.food_name)
    const more = items.length > 2 ? ` +${items.length - 2} more` : ''
    return {
      id: `assistant-meal:${key}`,
      title: `${meal[0].toUpperCase()}${meal.slice(1)} added by ${who}`,
      text: `${display(total(items, 'calories'))} kcal · ${names.join(', ')}${more}`,
      to: `/food/diary?date=${entry_date}`,
    }
  })
}

/** Remembers on this device that the assistant's meals among these were shown. */
export function useMarkSeen(entries: MealLog[]) {
  const ids = entries
    .filter((entry) => entry.added_by)
    .map((entry) => entry.id)
    .join(',')
  useEffect(() => {
    if (!ids) return
    foodDb.seen_meals
      .bulkPut(ids.split(',').map((id) => ({ id })))
      .catch((error: unknown) => console.error('Unable to note the meals as seen', error))
  }, [ids])
}
