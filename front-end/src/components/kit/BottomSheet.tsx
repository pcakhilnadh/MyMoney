import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, X } from 'lucide-react'
import { cn } from '@/lib/utils'

const FOCUSABLE =
  'button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]'
const iconButton =
  'flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none'

/**
 * A panel fixed to the bottom of the screen, as wide as the app. The title and `footer` stay put
 * while the content scrolls. `tall` fills most of the screen; otherwise it fits its content.
 */
export function BottomSheet({
  title,
  description,
  onClose,
  onBack,
  locked = false,
  tall = false,
  footer,
  children,
}: {
  title: string
  description?: string
  onClose: () => void
  /** Shows a back arrow, for sheets with more than one step. */
  onBack?: () => void
  /** Ignores attempts to close it, while something is being saved or made. */
  locked?: boolean
  tall?: boolean
  footer?: ReactNode
  children: ReactNode
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    return () => {
      document.body.style.overflow = overflow
      previouslyFocused?.focus?.()
    }
  }, [])

  const close = () => {
    if (!locked) onClose()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const at = document.activeElement
      if (event.shiftKey && (at === first || at === panelRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && at === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  return createPortal(
    // Shown outside the page, so it sets the My Money colours itself.
    <div
      data-app="money"
      style={{ background: 'none' }}
      className="fixed inset-0 z-50 flex items-end justify-center"
      onKeyDown={onKeyDown}
    >
      <div
        aria-hidden="true"
        onClick={close}
        className="dialog-backdrop absolute inset-0 bg-black/60"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'bottom-sheet relative flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-[24px] border border-b-0 border-white/10 bg-[#111830] outline-none',
          tall && 'h-[92dvh]',
        )}
      >
        <header className="flex items-center gap-3 px-5 pt-5 pb-3">
          {onBack && (
            <button
              type="button"
              aria-label="Back"
              disabled={locked}
              onClick={onBack}
              className={iconButton}
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-lg leading-tight font-semibold">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 truncate text-sm text-muted-foreground">{description}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={locked}
            onClick={close}
            className={iconButton}
          >
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
          {children}
        </div>
        {footer && (
          <div className="border-t border-white/10 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
