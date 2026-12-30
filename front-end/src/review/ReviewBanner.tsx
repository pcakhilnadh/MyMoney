import { ChevronRight, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSuggestions } from './api'

/** Points to the review list while something waits there. */
export function ReviewBanner() {
  const count = useSuggestions().data?.length ?? 0
  if (count === 0) return null
  return (
    <Link
      to="/money/review"
      className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
    >
      <Sparkles size={18} aria-hidden="true" className="shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">
          {count} {count === 1 ? 'suggestion' : 'suggestions'} to review
        </span>
        <span className="block text-xs text-muted-foreground">
          From your AI assistant. Not counted until you confirm.
        </span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />
    </Link>
  )
}
