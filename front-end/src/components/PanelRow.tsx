import type { ComponentType } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

/** One row of a panel in the top bar, leading to a screen. */
export function PanelRow({
  to,
  Icon,
  title,
  text,
  onClick,
}: {
  to: string
  Icon: ComponentType<{ size?: number | string }>
  title: string
  text: string
  onClick: () => void
}) {
  return (
    <Link to={to} onClick={onClick} className="notification">
      <span aria-hidden="true" className="notification-icon">
        <Icon size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug font-semibold break-words">{title}</span>
        <span className="block text-xs break-words text-[#b6b8c8]">{text}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-white/40" />
    </Link>
  )
}
