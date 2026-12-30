import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'

const ARROW =
  'flex size-8 shrink-0 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white active:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-25'

/** A period (a month or a year) between previous / next arrows, in a quiet outlined field. */
export function PeriodPager({
  label,
  shortLabel,
  unit,
  onPrev,
  onNext,
  canNext,
}: {
  label: string
  /** Used on narrow phones, when the pager shares its row. */
  shortLabel?: string
  /** "month" or "year", for the buttons' accessible names. */
  unit: string
  onPrev: () => void
  onNext: () => void
  canNext: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0a0e1a]/70 px-1 py-0.5">
      <button type="button" aria-label={`Previous ${unit}`} onClick={onPrev} className={ARROW}>
        <ChevronLeft size={18} />
      </button>
      <p
        aria-live="polite"
        className="flex min-w-0 items-center gap-1.5 text-sm font-semibold whitespace-nowrap"
      >
        <CalendarDays size={14} aria-hidden="true" className="shrink-0 text-white/55" />
        {shortLabel ? (
          <>
            <span className="max-[374px]:hidden">{label}</span>
            <span className="hidden max-[374px]:inline">{shortLabel}</span>
          </>
        ) : (
          label
        )}
      </p>
      <button
        type="button"
        aria-label={`Next ${unit}`}
        disabled={!canNext}
        onClick={onNext}
        className={ARROW}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
