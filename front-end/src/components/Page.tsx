import { useEffect, useRef, type ReactNode } from 'react'
import { BackButton, type BackTarget } from '@/nav/BackButton'
import { PageWaves } from './PageWaves'

const SHRUNK_AT_PX = 64
/** The sheet's corner radius in index.css. */
const CORNER_PX = 26

/** Tells the styles how far the page is scrolled, and when its sheet has reached the bar. */
function useFollowScroll() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const page = root.current!
    const corners = page.querySelector('.page-corners')!
    const sheet = page.querySelector('.page-sheet')!
    const follow = () => {
      const shrunk = Math.max(0, Math.min(1, window.scrollY / SHRUNK_AT_PX))
      page.style.setProperty('--shrunk', String(shrunk))
      // The corners stop near the bar while the sheet goes on under them.
      const edge = corners.getBoundingClientRect().bottom - CORNER_PX
      page.toggleAttribute('data-docked', edge - sheet.getBoundingClientRect().top > 0.5)
    }
    follow()
    window.addEventListener('scroll', follow, { passive: true })
    return () => window.removeEventListener('scroll', follow)
  }, [])
  return root
}

/**
 * The one layout of every titled screen in every app: a title bar that stays and shrinks as you
 * scroll, an optional summary, then the content on a rounded sheet. Home screens have no title
 * and use `HomePage`. Styles: `.page` in index.css.
 */
export function Page({
  title,
  subtitle,
  scrolledSubtitle,
  back,
  lead,
  actions,
  summary,
  children,
}: {
  title: string
  subtitle?: string
  /** Takes the subtitle's place once scrolled, such as the total that has left the screen. */
  scrolledSubtitle?: string
  /** For screens opened from another one. */
  back?: BackTarget
  /** A picture before the title. */
  lead?: ReactNode
  /** Up to two `page-key` icon buttons, or one `page-main` button. */
  actions?: ReactNode
  /** What the whole page depends on or adds up to: a period, a filter, a total. */
  summary?: ReactNode
  children: ReactNode
}) {
  const root = useFollowScroll()

  return (
    <div ref={root} className="page">
      <PageWaves />
      <header className="page-bar">
        <div className="page-bar-row">
          {back !== undefined && <BackButton to={back} />}
          {lead}
          <div className="min-w-0 flex-1">
            <h1 className="page-title" data-inner={back !== undefined || undefined}>
              {title}
            </h1>
            {(subtitle || scrolledSubtitle) && (
              <p className="page-subtitle">
                <span data-leaves={scrolledSubtitle ? '' : undefined}>{subtitle}</span>
                {scrolledSubtitle && (
                  <span data-arrives="" aria-hidden="true">
                    {scrolledSubtitle}
                  </span>
                )}
              </p>
            )}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      </header>
      {summary && <div className="page-summary">{summary}</div>}
      <div aria-hidden="true" className="page-corners" />
      <div className="page-sheet">{children}</div>
    </div>
  )
}

/**
 * An app's home screen: the same waves and sheet, but the figure that matters most today stands
 * where other screens have their title, and stays there while the sheet slides over it. `name` is only read out by screen readers.
 */
export function HomePage({
  name,
  top,
  children,
}: {
  name: string
  top?: ReactNode
  children: ReactNode
}) {
  const root = useFollowScroll()
  return (
    <div ref={root} className="page page-home">
      <h1 className="sr-only">{name}</h1>
      <div className="page-top">
        <PageWaves />
        <div className="relative">{top}</div>
      </div>
      <div aria-hidden="true" className="page-corners" />
      <div className="page-sheet">{children}</div>
    </div>
  )
}
