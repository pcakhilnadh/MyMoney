import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { LogOut } from 'lucide-react'

/** How long it takes to fill. In step with .sign-out in index.css. */
const FILL_MS = 1000
/** Further than this, the finger is swiping the panel away instead. */
const STILL = 10
/** How long it tells what to do after it was let go too early. */
const HINT_MS = 1500

/** Only says how it works to someone who needs to know. */
const SAYS = {
  idle: 'Sign out',
  filling: 'Hold to sign out',
  early: 'Press and hold',
  full: 'Signing out…',
}

/**
 * Signs out once it was held until the water filled it, so that a stray tap can't. Let go early,
 * and the water runs back.
 */
export function SignOutButton({ onSignOut }: { onSignOut: () => void }) {
  const [state, setState] = useState<keyof typeof SAYS>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const from = useRef({ x: 0, y: 0 })
  /** Whether the click that follows comes from a press, which only counts when held. */
  const pressed = useRef(false)
  useEffect(() => () => clearTimeout(timer.current), [])

  const finish = () => {
    setState('full')
    onSignOut()
  }
  const hold = () => {
    pressed.current = true
    if (state !== 'idle' && state !== 'early') return
    clearTimeout(timer.current)
    setState('filling')
    timer.current = setTimeout(finish, FILL_MS)
  }
  const letGo = () => {
    if (state !== 'filling') return
    clearTimeout(timer.current)
    setState('early')
    timer.current = setTimeout(() => setState('idle'), HINT_MS)
  }
  const isPress = (event: KeyboardEvent) => event.key === 'Enter' || event.key === ' '

  return (
    <button
      type="button"
      aria-label={state === 'full' ? SAYS.full : SAYS.idle}
      data-state={state}
      disabled={state === 'full'}
      className="sign-out"
      onPointerDown={(event: PointerEvent) => {
        if (event.button !== 0 || !event.isPrimary) return
        from.current = { x: event.clientX, y: event.clientY }
        hold()
      }}
      onPointerMove={(event) => {
        const { x, y } = from.current
        if (Math.hypot(event.clientX - x, event.clientY - y) > STILL) letGo()
      }}
      onPointerUp={letGo}
      onPointerLeave={letGo}
      onPointerCancel={letGo}
      onKeyDown={(event) => {
        if (isPress(event) && !event.repeat) hold()
      }}
      onKeyUp={(event) => {
        if (isPress(event)) letGo()
      }}
      onBlur={letGo}
      // A long press would open the browser's menu.
      onContextMenu={(event) => event.preventDefault()}
      onClick={() => {
        // A screen reader can't hold; it clicks without a press, and never by accident.
        if (!pressed.current && state !== 'full') finish()
        pressed.current = false
      }}
    >
      <span aria-hidden="true" className="sign-out-water" />
      <span key={state} className="sign-out-text">
        <LogOut size={16} aria-hidden="true" />
        {SAYS[state]}
      </span>
    </button>
  )
}
