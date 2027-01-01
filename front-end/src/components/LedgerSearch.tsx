import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Search, X } from 'lucide-react'

/** The key that opens the search box, which grows out of it over the row the key is in. */
export function LedgerSearch({
  query,
  onChange,
  row,
  children,
}: {
  query: string
  onChange: (query: string) => void
  /** The row, given its key. */
  row: (key: ReactNode) => ReactNode
  /** What was found, under the box. */
  children?: ReactNode
}) {
  const [asked, setAsked] = useState(false)
  const open = asked || query !== ''
  const input = useRef<HTMLInputElement>(null)
  const key = useRef<HTMLButtonElement>(null)

  function start() {
    // Phones only bring up the keyboard for a focus inside the tap itself.
    flushSync(() => setAsked(true))
    input.current?.focus({ preventScroll: true })
  }
  function type(text: string) {
    setAsked(true) // Stays open once emptied.
    onChange(text)
  }
  function close() {
    // The key can take the focus only once the row is back.
    flushSync(() => {
      setAsked(false)
      onChange('')
    })
    key.current?.focus({ preventScroll: true })
  }

  return (
    <div role="search">
      <div className="ledger-search" data-open={open || undefined}>
        <div className="ledger-search-row" inert={open}>
          {row(
            <button
              ref={key}
              type="button"
              aria-label="Search transactions"
              onClick={start}
              className="ledger-key ledger-search-key"
            >
              <Search aria-hidden="true" size={15} />
            </button>,
          )}
        </div>
        <div className="ledger-search-box" inert={!open}>
          <Search aria-hidden="true" size={16} />
          <input
            ref={input}
            value={query}
            maxLength={120}
            placeholder="Search by title or amount"
            aria-label="Title or amount"
            autoComplete="off"
            enterKeyHint="search"
            onChange={(event) => type(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') close()
              // The list is already there; the keyboard is in its way.
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
          <button type="button" aria-label="Close search" onClick={close}>
            <X aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
      {children}
    </div>
  )
}
