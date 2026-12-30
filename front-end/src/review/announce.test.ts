import { expect, it } from 'vitest'
import { announcement } from './announce'

const from = (source: string, action: 'add' | 'edit' = 'add') => ({ source, action })

it('says how many arrived and from whom', () => {
  expect(announcement([from('Muse')])).toEqual({
    title: '1 new transaction',
    text: 'Detected by Muse',
  })
  expect(announcement([from('Muse'), from('Claude')])).toEqual({
    title: '2 new transactions',
    text: 'Detected by your AI assistants',
  })
  expect(announcement([from('Muse'), from('Muse', 'edit')])).toEqual({
    title: '2 new suggestions',
    text: 'From Muse',
  })
})
