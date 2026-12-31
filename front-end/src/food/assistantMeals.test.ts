import { expect, test } from 'vitest'
import type { MealLog } from '@/db/types'
import { assistantMeals } from './assistantMeals'

const now = new Date('2026-12-31T12:00:00Z')
const log = (id: string, values: Partial<MealLog> = {}) =>
  ({
    id,
    entry_date: '2026-12-31',
    meal: 'lunch',
    food_name: id,
    calories: 100,
    added_by: 'Claude',
    created_at: '2026-12-31T08:00:00Z',
    ...values,
  }) as MealLog

test('one message for a meal of several foods, leading to its day', () => {
  expect(assistantMeals([log('Rice'), log('Dal'), log('Curd')], new Set(), now)).toEqual([
    {
      id: 'assistant-meal:2026-12-31:lunch',
      title: 'Lunch added by Claude',
      text: '300 kcal · Rice, Dal +1 more',
      to: '/food/diary?date=2026-12-31',
    },
  ])
})

test('nothing about own, seen or old meals', () => {
  const entries = [
    log('Own', { added_by: null }),
    log('Seen'),
    log('Old', { created_at: '2026-12-01T08:00:00Z' }),
  ]
  expect(assistantMeals(entries, new Set(['Seen']), now)).toEqual([])
})

test('newest meal first, and no single name when two assistants added one', () => {
  const found = assistantMeals(
    [
      log('Egg', { meal: 'breakfast', created_at: '2026-12-31T05:00:00Z' }),
      log('Rice'),
      log('Dal', { added_by: 'Muse' }),
    ],
    new Set(),
    now,
  )
  expect(found.map((meal) => meal.title)).toEqual([
    'Lunch added by your AI assistants',
    'Breakfast added by Claude',
  ])
})
