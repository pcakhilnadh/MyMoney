import { ArrowRight, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSuggestions } from './api'

/** Leads to the review list while something waits there. */
export function ReviewBanner() {
  const waiting = useSuggestions() ?? []
  if (waiting.length === 0) return null
  const sources = new Set(waiting.map((item) => item.source))
  const who = sources.size === 1 ? [...sources][0] : 'your AI assistants'
  return (
    <Link to="/money/review" className="review-card group">
      <span aria-hidden="true" className="review-card-icon">
        <Sparkles size={22} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-tight font-bold">
          {waiting.length} {waiting.length === 1 ? 'suggestion' : 'suggestions'} to review
        </span>
        <span className="mt-1 block text-xs text-[#b9c6ea]">
          From {who}. Not counted until you confirm.
        </span>
      </span>
      <span aria-hidden="true" className="review-card-arrow">
        <ArrowRight size={18} strokeWidth={2.5} />
      </span>
    </Link>
  )
}
