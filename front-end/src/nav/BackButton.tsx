import type { MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useBack } from './useBack'

/**
 * Where back leads: a path, used when there's nowhere to go back to in this tab, or a step
 * back inside the screen (closing a form) instead of a change of screen.
 */
export type BackTarget = string | (() => void)

/** The app's one back button. It sits at the start of a page's title bar: see Page.tsx. */
export function BackButton({ to }: { to: BackTarget }) {
  if (typeof to === 'string') return <BackLink fallback={to} />
  return (
    <button type="button" onClick={to} aria-label="Back" className="page-key">
      <Arrow />
    </button>
  )
}

function BackLink({ fallback }: { fallback: string }) {
  const back = useBack(fallback)
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // Let new-tab clicks through; a plain click goes back the way you came.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    back.go()
  }
  return (
    <Link
      to={back.to}
      onClick={onClick}
      className="page-key"
      data-no-return=""
      aria-label={back.label === 'Back' ? 'Back' : `Back to ${back.label}`}
    >
      <Arrow />
    </Link>
  )
}

const Arrow = () => <ChevronLeft size={21} strokeWidth={2.2} aria-hidden="true" />
