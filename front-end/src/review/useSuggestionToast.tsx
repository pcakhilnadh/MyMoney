import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sparkles } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { ToastItem } from '@/components/ToastStack'
import { announcement, type Announcement } from './announce'
import { checkForSuggestions } from './api'
import { markAnnounced, unannouncedSuggestions } from './store'

const SHOW_MS = 5000

/**
 * A short message on My Money's pages when an assistant's suggestions arrive, once for each.
 * It goes by itself, but not while the pile is `open`, nor before it was seen when `piled`.
 */
export function useSuggestionToast({
  open,
  piled,
}: {
  open: boolean
  piled: boolean
}): ToastItem | null {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const arrived = useLiveQuery(unannouncedSuggestions, [])
  const [message, setMessage] = useState<Announcement | null>(null)
  const seen = useRef(false)
  const inMoney = pathname.startsWith('/money/')
  const inReview = pathname.startsWith('/money/review')
  // It would cover the form's own button; it can wait.
  const canShow = inMoney && !inReview && pathname !== '/money/expenses/new'

  useEffect(() => {
    if (inMoney) checkForSuggestions()
  }, [inMoney, pathname])

  useEffect(() => {
    if (!arrived?.length || !(canShow || inReview)) return
    seen.current = false
    setMessage(canShow ? announcement(arrived) : null)
    void markAnnounced(arrived.map((item) => item.id))
  }, [arrived, canShow, inReview])

  useEffect(() => {
    if (open) seen.current = true
    if (!message || open || (piled && !seen.current)) return
    const timer = setTimeout(() => setMessage(null), SHOW_MS)
    return () => clearTimeout(timer)
  }, [message, open, piled])

  if (!message || !canShow) return null
  return {
    id: 'suggestions',
    label: 'New from your AI assistant',
    icon: <Sparkles size={18} />,
    ...message,
    button: {
      text: 'Review',
      onClick: () => {
        setMessage(null)
        void navigate('/money/review')
      },
    },
  }
}
