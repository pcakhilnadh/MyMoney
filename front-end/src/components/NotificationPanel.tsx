import { Check, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useNotifications } from '@/notifications/context'
import { APPS } from './apps'

/** Everything that waits, under the app it comes from. A tap opens where it can be dealt with. */
export function NotificationPanel({ onLeave }: { onLeave: () => void }) {
  const waiting = useNotifications()
  return (
    <div className="max-h-[calc(100dvh-var(--top-bar-height)-6rem)] space-y-4 overflow-y-auto px-3.5 pt-1.5 pb-4.5">
      <h2 className="px-1 text-lg font-bold tracking-tight">Notifications</h2>
      {waiting.length === 0 && (
        <div className="flex flex-col items-center gap-2 pt-2 pb-5 text-center">
          <span
            aria-hidden="true"
            className="grid size-12 place-items-center rounded-full bg-white/8 text-(--top-light)"
          >
            <Check size={22} />
          </span>
          <p className="font-semibold">You’re all caught up</p>
          <p className="text-xs text-[#b6b8c8]">New things from your apps show up here.</p>
        </div>
      )}
      {APPS.map(({ id, label, Icon }) => {
        const own = waiting.filter(({ app }) => app === id)
        if (own.length === 0) return null
        return (
          <section key={id} data-tile={id} aria-label={label} className="app-colors space-y-2">
            <h3 className="flex items-center gap-1.5 px-1 text-xs font-semibold text-(--tile-light)">
              <Icon size={13} aria-hidden="true" />
              {label}
            </h3>
            <ul className="space-y-2">
              {own.map((item) => (
                <li key={item.id}>
                  <Link to={item.to} onClick={onLeave} className="notification">
                    <span aria-hidden="true" className="notification-icon">
                      <item.Icon size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-snug font-semibold break-words">
                        {item.title}
                      </span>
                      <span className="block text-xs break-words text-[#b6b8c8]">{item.text}</span>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-white/40" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
