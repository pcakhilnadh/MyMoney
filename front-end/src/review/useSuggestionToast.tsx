import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sparkles } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { TOAST_ACTION, type ToastItem } from '@/components/ToastStack'
import { announcement } from './announce'
import { checkForSuggestions } from './api'
import { markAnnounced, unannouncedSuggestions } from './store'

const SHOW_MS = 5000

/**
 * A short message on My Money's pages when an assistant's suggestions arrive, once for each.
 * It stays while `held`.
 */
export function useSuggestionToast(held: boolean): ToastItem | null {
  const { pathname } = useLocation()
  const arrived = useLiveQuery(unannouncedSuggestions, [])
  const [message, setMessage] = useState<string | null>(null)
  const inMoney = pathname.startsWith('/money/')
  const inReview = pathname.startsWith('/money/review')
  // It would cover the form's own button; it can wait.
  const canShow = inMoney && !inReview && pathname !== '/money/expenses/new'

  useEffect(() => {
    if (inMoney) checkForSuggestions()
  }, [inMoney, pathname])

  useEffect(() => {
    if (!arrived?.length || !(canShow || inReview)) return
    setMessage(canShow ? announcement(arrived) : null)
    void markAnnounced(arrived.map((item) => item.id))
  }, [arrived, canShow, inReview])

  useEffect(() => {
    if (!message || held) return
    const timer = setTimeout(() => setMessage(null), SHOW_MS)
    return () => clearTimeout(timer)
  }, [message, held])

  if (!message || !canShow) return null
  return {
    id: 'suggestions',
    label: 'New from your AI assistant',
    icon: <Sparkles size={18} />,
    title: message,
    actions: (
      <Link to="/money/review" onClick={() => setMessage(null)} className={TOAST_ACTION}>
        Review
      </Link>
    ),
  }
}
