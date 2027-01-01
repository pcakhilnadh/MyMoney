import { useEffect, useRef, type RefObject } from 'react'

/** A finger moves this much before it is clear which way it is going. */
const UNSURE = 6
/** Let go past this share of the panel, it closes; before it, it opens again. */
const FAR_ENOUGH = 0.3
/** A flick closes it from anywhere, in pixels a millisecond. */
const FLICK = 0.45
/** How long it takes to close from fully open, and at the least. In step with index.css. */
const CLOSE_MS = 340
const LEAST_MS = 160

/**
 * Lets the open panel of the top bar be pushed up and away, like a phone's notifications. Its
 * bottom edge stays with the finger. A finger can push anywhere the panel has nothing further down
 * to scroll to; a mouse pushes the handle. Returns whether the last press on the handle moved it,
 * so that it isn't a click too.
 */
export function useSwipeShut(
  header: RefObject<HTMLElement | null>,
  /** The open panel's id, or null while closed. */
  panel: string | null,
  close: () => void,
) {
  const pushed = useRef(false)
  const shut = useRef(close)
  useEffect(() => {
    shut.current = close
  })

  useEffect(() => {
    const bar = header.current
    const fold = panel && document.getElementById(panel)
    if (!bar || !fold) return
    let start: { x: number; y: number } | null = null
    let following = false
    let height = 0
    let open = 1
    let last = { y: 0, at: 0 }
    let speed = 0

    const begin = (x: number, y: number, at: number) => {
      start = { x, y }
      last = { y, at }
      speed = 0
      following = false
      pushed.current = false
    }

    /** Whether the panel took the movement. */
    const follow = (x: number, y: number, at: number) => {
      if (!start) return false
      if (!following) {
        const up = start.y - y
        const across = Math.abs(x - start.x)
        if (Math.max(Math.abs(up), across) < UNSURE) return false
        // Down or sideways isn't for closing.
        if (up < across) {
          start = null
          return false
        }
        following = pushed.current = true
        height = fold.offsetHeight
        start.y = y
        bar.dataset.pushed = ''
      }
      if (at > last.at) speed = (last.y - y) / (at - last.at)
      last = { y, at }
      open = Math.min(1, Math.max(0, 1 - (start.y - y) / height))
      fold.style.gridTemplateRows = `${open}fr`
      bar.style.setProperty('--open', String(open))
      return true
    }

    const settle = () => {
      delete bar.dataset.pushed
      fold.style.gridTemplateRows = ''
      bar.style.removeProperty('--open')
    }

    const end = (at: number, cancelled = false) => {
      if (following) {
        // Held still before letting go: where it is decides, not how it got there.
        const flicked = at - last.at < 80 ? speed : 0
        const closes = !cancelled && flicked > -FLICK && (flicked > FLICK || open < 1 - FAR_ENOUGH)
        settle()
        if (closes) {
          // What is left of the way takes what is left of the time.
          bar.style.setProperty('--fold-time', `${Math.max(LEAST_MS, CLOSE_MS * open)}ms`)
          setTimeout(() => bar.style.removeProperty('--fold-time'), CLOSE_MS)
          shut.current()
        }
      }
      start = null
      following = false
    }

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return end(event.timeStamp, true)
      const target = event.target as Element
      const list = target.closest('.panel-scroll')
      const more = list && list.scrollTop + list.clientHeight < list.scrollHeight - 1
      if (more || target.closest('.top-bar-row')) return
      const [touch] = event.touches
      begin(touch.clientX, touch.clientY, event.timeStamp)
    }
    const onTouchMove = (event: TouchEvent) => {
      const [touch] = event.touches
      if (follow(touch.clientX, touch.clientY, event.timeStamp) && event.cancelable)
        event.preventDefault()
    }
    const onTouchEnd = (event: TouchEvent) => end(event.timeStamp, event.type === 'touchcancel')

    const onMouseDown = (event: MouseEvent) => {
      if (event.button === 0 && (event.target as Element).closest('.top-bar-handle'))
        begin(event.clientX, event.clientY, event.timeStamp)
    }
    const onMouseMove = (event: MouseEvent) => {
      if (follow(event.clientX, event.clientY, event.timeStamp)) event.preventDefault()
    }
    const onMouseUp = (event: MouseEvent) => end(event.timeStamp)

    bar.addEventListener('touchstart', onTouchStart, { passive: true })
    bar.addEventListener('touchmove', onTouchMove, { passive: false })
    bar.addEventListener('touchend', onTouchEnd)
    bar.addEventListener('touchcancel', onTouchEnd)
    bar.addEventListener('mousedown', onMouseDown)
    // The mouse may leave the handle, or the window, while it pushes.
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      settle()
      bar.removeEventListener('touchstart', onTouchStart)
      bar.removeEventListener('touchmove', onTouchMove)
      bar.removeEventListener('touchend', onTouchEnd)
      bar.removeEventListener('touchcancel', onTouchEnd)
      bar.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [header, panel])

  return pushed
}
