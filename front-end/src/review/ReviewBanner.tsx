import { ArrowRight, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSuggestions } from './api'

/** Leads to the review list while something waits there. */
export function ReviewBanner() {
  const count = useSuggestions()?.length ?? 0
  if (count === 0) return null
  return (
    <Link to="/money/review" className="review-card">
      <Sparkles size={18} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">
        {count} AI {count === 1 ? 'Suggestion' : 'Suggestions'}
      </span>
      <span aria-hidden="true" className="review-card-arrow">
        <ArrowRight size={16} strokeWidth={2.5} />
      </span>
    </Link>
  )
}
