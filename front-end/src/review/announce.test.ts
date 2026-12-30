import { expect, it } from 'vitest'
import { announcement } from './announce'

const from = (source: string, action: 'add' | 'edit' = 'add') => ({ source, action })

it('says how many arrived and from whom', () => {
  expect(announcement([from('Muse')])).toBe('1 new transaction detected by Muse')
  expect(announcement([from('Muse'), from('Muse')])).toBe('2 new transactions detected by Muse')
  expect(announcement([from('Muse'), from('Muse', 'edit')])).toBe('2 new suggestions from Muse')
  expect(announcement([from('Muse'), from('Claude')])).toBe(
    '2 new transactions detected by your AI assistants',
  )
})
