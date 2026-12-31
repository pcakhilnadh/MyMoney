import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'
import { bounce, isPastLimit, LIMIT, scrollsItself, stretch } from '@/lib/rubberBand'

type Phase = 'idle' | 'pulling' | 'ready' | 'refreshing'
type Side = 'top' | 'bottom'

const SAYS: Record<Exclude<Phase, 'idle'>, string> = {
  pulling: 'Keep pulling to refresh',
  ready: 'Release to refresh',
  refreshing: 'Refreshing…',
}
/** How far the content stays out of the way of the message while refreshing. */
const HOLD = 56
/** Long enough to see that letting go did something. */
const RELOAD_AFTER_MS = 500
/** A little longer than the spring in index.css. */
const SPRING_MS = 600
/** How long a bounce takes to reach its furthest. */
const BOUNCE_MS = 140
/** A finger moves this much before it is clear which way it is going. */
const UNSURE = 6

/** The end of the page that moving the content this way (down is positive) would pull at. */
function endReached(direction: number): Side | null {
  if (direction > 0 && window.scrollY <= 0) return 'top'
  const bottom = document.documentElement.scrollHeight - window.innerHeight
  return direction < 0 && window.scrollY >= bottom - 1 ? 'bottom' : null
}

/**
 * The page of every screen, in all apps. Whenever a swipe takes it past its top or bottom, it
 * stretches like a rubber band and springs back. A swipe that starts at the top and goes past the
 * limit reloads the app; it doesn't ask for a sync.
 */
export function PullToRefresh({ className, children }: { className: string; children: ReactNode }) {
  const main = useRef<HTMLElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  /** What the message says; it stays while the page springs back. */
  const [said, setSaid] = useState<Phase>('idle')
  if (phase !== 'idle' && phase !== said) setSaid(phase)

  useEffect(() => {
    const page = main.current!
    let refreshing = false
    let settling: ReturnType<typeof setTimeout> | undefined
    let letGo: ReturnType<typeof setTimeout> | undefined

    /** Moves the content by this much, or lets it go. Written directly, as a finger moves fast. */
    function move(pull: number, how: 'following' | 'bouncing' | 'springing') {
      page.dataset.moves = how
      page.style.setProperty('--pull', `${pull}px`)
      page.style.setProperty('--pulled', String(Math.min(1, Math.abs(pull) / LIMIT)))
      clearTimeout(settling)
      clearTimeout(letGo)
      content.current!.style.transform = 'translateY(var(--pull))'
      // Left on, a transform would misplace anything fixed inside the page.
      if (!pull && how === 'springing')
        settling = setTimeout(() => {
          if (content.current) content.current.style.transform = ''
          setSaid('idle')
        }, SPRING_MS)
    }

    // ── A finger on the page ──
    let start: { x: number; y: number; atTop: boolean } | null = null
    let lastY = 0
    /** Where the finger was when the page reached its end. */
    let pulledFrom = 0
    let side: Side | null = null
    let pull = 0
    let touchedAt = -Infinity

    const refreshable = () => side === 'top' && start!.atTop

    const onStart = (event: TouchEvent) => {
      if (side) release()
      start = null
      if (event.touches.length !== 1 || event.defaultPrevented || refreshing) return
      if (scrollsItself(event.target as Element, page)) return
      const [touch] = event.touches
      start = { x: touch.clientX, y: touch.clientY, atTop: window.scrollY <= 0 }
      lastY = touch.clientY
      touchedAt = event.timeStamp
    }

    const onMove = (event: TouchEvent) => {
      if (!start) return
      if (event.touches.length !== 1) return onEnd(event)
      const [touch] = event.touches
      const direction = touch.clientY - lastY
      lastY = touch.clientY
      touchedAt = event.timeStamp
      if (!side) {
        const across = Math.abs(touch.clientX - start.x)
        const along = Math.abs(touch.clientY - start.y)
        if (Math.max(across, along) < UNSURE) return
        // Still where it started and going sideways: a swipe on a row, not on the page.
        if (across > along) {
          start = null
          return
        }
        side = endReached(direction)
        if (!side) return
        pulledFrom = touch.clientY - direction
      }
      const distance = touch.clientY - pulledFrom
      if (side === 'top' ? distance <= 0 : distance >= 0) {
        // Pushed all the way back: from here the page scrolls again.
        release()
        return
      }
      if (event.cancelable) event.preventDefault()
      pull = stretch(distance)
      move(pull, 'following')
      if (refreshable()) setPhase(isPastLimit(pull) ? 'ready' : 'pulling')
    }

    function release() {
      side = null
      pull = 0
      move(0, 'springing')
      setPhase('idle')
    }

    const onEnd = (event: TouchEvent) => {
      touchedAt = event.timeStamp
      if (side && refreshable() && isPastLimit(pull) && event.type === 'touchend') {
        refreshing = true
        side = null
        setPhase('refreshing')
        move(HOLD, 'springing')
        setTimeout(() => window.location.reload(), RELOAD_AFTER_MS)
      } else if (side) release()
      start = null
    }

    // ── A flick that runs into the end ──
    let last = { y: window.scrollY, at: 0, speed: 0 }
    const onScroll = (event: Event) => {
      const y = window.scrollY
      const took = event.timeStamp - last.at
      const speed = took > 0 && took < 100 ? (y - last.y) / took : 0
      // The last step is cut short by the end, so the one before tells how fast it came. A jump
      // made by the app has no step before.
      const came = last.speed
      last = { y, at: event.timeStamp, speed }
      if (start || side || refreshing || event.timeStamp - touchedAt > 4000) return
      if (!came || !endReached(-came)) return
      last.speed = 0
      move(bounce(-came), 'bouncing')
      letGo = setTimeout(() => move(0, 'springing'), BOUNCE_MS)
    }

    // ── Two fingers on a touchpad, or a wheel ──
    let wheeled = 0
    let strongest = 0
    let wheelAt = 0
    const onWheel = (event: WheelEvent) => {
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      if (event.timeStamp - wheelAt > 200) wheeled = strongest = 0
      wheelAt = event.timeStamp
      if (event.ctrlKey || start || refreshing || Math.abs(event.deltaX) > Math.abs(delta)) return
      if (!delta || !endReached(-delta) || scrollsItself(event.target as Element, page)) return
      strongest = Math.max(strongest, Math.abs(delta))
      // What follows a swipe on a touchpad fades out; it shouldn't hold the page stretched.
      if (Math.abs(delta) < strongest * 0.6) return
      wheeled = Math.max(-140, Math.min(140, wheeled - delta * 0.4))
      move(stretch(wheeled), 'bouncing')
      letGo = setTimeout(() => move(0, 'springing'), BOUNCE_MS)
    }

    page.addEventListener('touchstart', onStart, { passive: true })
    page.addEventListener('touchmove', onMove, { passive: false })
    page.addEventListener('touchend', onEnd)
    page.addEventListener('touchcancel', onEnd)
    page.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(settling)
      clearTimeout(letGo)
      page.removeEventListener('touchstart', onStart)
      page.removeEventListener('touchmove', onMove)
      page.removeEventListener('touchend', onEnd)
      page.removeEventListener('touchcancel', onEnd)
      page.removeEventListener('wheel', onWheel)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  return (
    <main ref={main} data-pull={said} className={className}>
      <div className="pull-message" aria-live="polite">
        {said !== 'idle' && (
          <span className="pull-pill">
            <PullIcon phase={said} />
            {SAYS[said]}
          </span>
        )}
      </div>
      <div ref={content} className="pull-content space-y-5">
        {children}
      </div>
    </main>
  )
}

/** A ring that fills as the page is pulled, then turns while it refreshes. */
function PullIcon({ phase }: { phase: Phase }) {
  return (
    <span aria-hidden="true" className="pull-icon">
      <svg viewBox="0 0 28 28" className="pull-ring">
        <circle cx="14" cy="14" r="12" pathLength="1" className="pull-ring-track" />
        <circle cx="14" cy="14" r="12" pathLength="1" className="pull-ring-fill" />
      </svg>
      {phase !== 'refreshing' && <ArrowDown size={15} strokeWidth={2.6} />}
    </span>
  )
}
