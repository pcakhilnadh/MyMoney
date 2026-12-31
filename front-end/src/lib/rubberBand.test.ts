import { expect, test } from 'vitest'
import { bounce, isPastLimit, stretch } from './rubberBand'

test('follows the finger less and less, the same both ways, and never beyond its end', () => {
  const steps = [0, 100, 200, 300].map(stretch)
  expect(steps[1] - steps[0]).toBeGreaterThan(steps[2] - steps[1])
  expect(steps[2] - steps[1]).toBeGreaterThan(steps[3] - steps[2])
  expect(stretch(-100)).toBe(-stretch(100))
  expect(stretch(100_000)).toBeLessThan(160)
})

test('a short pull only stretches; a long one refreshes', () => {
  expect(isPastLimit(stretch(120))).toBe(false)
  expect(isPastLimit(stretch(180))).toBe(true)
  expect(isPastLimit(stretch(-180))).toBe(false)
})

test('a faster flick bounces further, up to a point', () => {
  expect(bounce(2)).toBeGreaterThan(bounce(1))
  expect(bounce(-1)).toBe(-bounce(1))
  expect(bounce(50)).toBe(48)
})
