import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, Check, CloudOff } from 'lucide-react'
import { isPastLimit, LIMIT, scrollsItself, stretch } from '@/lib/rubberBand'
import { useSync } from '@/sync/SyncProvider'

type Phase = 'idle' | 'pulling' | 'ready' | 'refreshing' | 'done' | 'offline' | 'failed'

const SAYS: Record<Exclude<Phase, 'idle'>, string> = {
  pulling: 'Keep pulling to refresh',
  ready: 'Release to refresh',
  refreshing: 'Refreshing…',
  done: 'Up to date',
  offline: 'You’re offline',
  failed: 'Couldn’t refresh',
}
/** How far the content stays out of the way of the message while refreshing. */
const HOLD = 56
const SHOW_AT_LEAST_MS = 600
const SHOW_AT_MOST_MS = 10_000
const RESULT_MS = 900
/** A little longer than the spring in index.css. */
const SPRING_MS = 600

/**
 * The page of every screen, in all apps. Pulled past its top or bottom, it stretches like a rubber band and springs back.
 * Pulled past the limit at the top, letting go syncs. The page itself is not reloaded, so nothing
 * being typed is lost.
 */
export function PullToRefresh({
  className,
  refreshes = true,
  children,
}: {
  className: string
  /** Off for someone not signed in, who has nothing to sync: the page only stretches. */
  refreshes?: boolean
  children: ReactNode
}) {
  const main = useRef<HTMLElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  /** What the message says; it stays while the page springs back. */
  const [said, setSaid] = useState<Phase>('idle')
  const [synced, setSynced] = useState(false)
  const { state, syncNow } = useSync()
  const queries = useQueryClient()

  async function refresh() {
    setSynced(false)
    if (!navigator.onLine) return setPhase('offline')
    setPhase('refreshing')
    void queries.invalidateQueries()
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
    await Promise.all([Promise.race([syncNow(), wait(SHOW_AT_MOST_MS)]), wait(SHOW_AT_LEAST_MS)])
    setSynced(true)
  }

  // A sync that was already running can end after ours was asked for.
  const result = phase === 'refreshing' && synced && state !== 'syncing' ? state : null
  if (result) setPhase(result === 'error' ? 'failed' : result === 'offline' ? 'offline' : 'done')

  if (phase !== 'idle' && phase !== said) setSaid(phase)

  const latest = useRef({ phase, refresh, refreshes })
  useEffect(() => {
    latest.current = { phase, refresh, refreshes }
  })

  const settling = useRef<ReturnType<typeof setTimeout>>(undefined)

  /** Moves the content by this much, or lets it go. Written directly, as a finger moves fast. */
  function move(pull: number, following: boolean) {
    const style = main.current!.style
    main.current!.toggleAttribute('data-following', following)
    style.setProperty('--pull', `${pull}px`)
    style.setProperty('--pulled', String(Math.min(1, Math.abs(pull) / LIMIT)))
    clearTimeout(settling.current)
    content.current!.style.transform = 'translateY(var(--pull))'
    // Left on, a transform would misplace anything fixed inside the page.
    if (!pull && !following)
      settling.current = setTimeout(() => {
        if (content.current) content.current.style.transform = ''
        setSaid('idle')
      }, SPRING_MS)
  }

  useEffect(() => {
    if (phase === 'refreshing') move(HOLD, false)
    if (phase === 'done' || phase === 'offline' || phase === 'failed') {
      move(HOLD, false)
      const timer = setTimeout(() => {
        move(0, false)
        setPhase('idle')
      }, RESULT_MS)
      return () => clearTimeout(timer)
    }
  }, [phase])

  useEffect(() => {
    const page = main.current!
    let start: { x: number; y: number } | null = null
    let side: 'top' | 'bottom' | null = null
    let pull = 0

    const onStart = (event: TouchEvent) => {
      start = null
      side = null
      const { phase } = latest.current
      if (event.touches.length !== 1 || event.defaultPrevented || phase !== 'idle') return
      if (scrollsItself(event.target as Element, page)) return
      const [touch] = event.touches
      start = { x: touch.clientX, y: touch.clientY }
    }

    const onMove = (event: TouchEvent) => {
      if (!start) return
      if (event.touches.length !== 1) return onEnd()
      const [touch] = event.touches
      const dy = touch.clientY - start.y
      if (!side) {
        // The first move decides whose gesture it is: ours only at an end of the page.
        const root = document.documentElement
        const atTop = window.scrollY <= 0
        const atBottom = window.scrollY + window.innerHeight >= root.scrollHeight - 1
        const sideways = Math.abs(touch.clientX - start.x) > Math.abs(dy)
        if (dy === 0 && !sideways) return
        side = dy > 0 && atTop ? 'top' : dy < 0 && atBottom ? 'bottom' : null
        if (!side || sideways || !event.cancelable) {
          start = side = null
          return
        }
      }
      if (event.cancelable) event.preventDefault()
      pull = stretch(side === 'top' ? Math.max(0, dy) : Math.min(0, dy))
      move(pull, true)
      if (side === 'top' && latest.current.refreshes)
        setPhase(isPastLimit(pull) ? 'ready' : 'pulling')
    }

    const onEnd = () => {
      if (side) {
        if (side === 'top' && latest.current.refreshes && isPastLimit(pull))
          void latest.current.refresh()
        else {
          move(0, false)
          setPhase('idle')
        }
      }
      start = side = null
      pull = 0
    }

    const onCancel = () => {
      pull = 0
      onEnd()
    }

    page.addEventListener('touchstart', onStart, { passive: true })
    page.addEventListener('touchmove', onMove, { passive: false })
    page.addEventListener('touchend', onEnd)
    page.addEventListener('touchcancel', onCancel)
    return () => {
      page.removeEventListener('touchstart', onStart)
      page.removeEventListener('touchmove', onMove)
      page.removeEventListener('touchend', onEnd)
      page.removeEventListener('touchcancel', onCancel)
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
  const Icon =
    phase === 'done' ? Check : phase === 'offline' || phase === 'failed' ? CloudOff : ArrowDown
  return (
    <span aria-hidden="true" className="pull-icon">
      <svg viewBox="0 0 28 28" className="pull-ring">
        <circle cx="14" cy="14" r="12" pathLength="1" className="pull-ring-track" />
        <circle cx="14" cy="14" r="12" pathLength="1" className="pull-ring-fill" />
      </svg>
      {phase !== 'refreshing' && (
        <Icon key={phase === 'ready' ? 'pulling' : phase} size={15} strokeWidth={2.6} />
      )}
    </span>
  )
}
