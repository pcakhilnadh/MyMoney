/** The most the content can move, however far the finger goes. */
const FURTHEST = 160
const EASE = 0.7
/** Moved this far, letting go refreshes. */
export const LIMIT = 64

/** How far the content follows a finger moved this far: ever less, like a rubber band. */
export function stretch(distance: number): number {
  const eased = (Math.abs(distance) * EASE) / FURTHEST
  return Math.sign(distance) * FURTHEST * (1 - 1 / (eased + 1))
}

/** How far the content overshoots when it reaches its end at this speed, in pixels a millisecond. */
export const bounce = (speed: number) => Math.sign(speed) * Math.min(48, Math.abs(speed) * 22)

export const isPastLimit = (pull: number) => pull >= LIMIT

/** Whether a touch here belongs to a dialog, a menu or a box with its own scrolling. */
export function scrollsItself(target: Element, page: Element): boolean {
  if (target.closest('dialog, [role="dialog"], [role="alertdialog"], input[type="range"]'))
    return true
  for (let el: Element | null = target; el && el !== page; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1) continue
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return true
  }
  return false
}
