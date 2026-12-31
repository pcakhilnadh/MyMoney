import { useEffect, useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import { revokeAuthSession, type AuthSession } from '@/auth/api'
import { useAuth } from '@/auth/AuthContext'
import { ConnectionCard, ConnectionNote, ConnectionSection } from '@/components/Connections'
import { endOnServer, moment } from '@/lib/connections'
import { cachedAuthSessions, forgetAuthSession } from '@/sync/SyncProvider'

const isPhone = (device: string | null) => /iphone|ipad|android/i.test(device ?? '')

/** The devices signed in to this account, each with a way to sign it out. */
export function ActiveSessions() {
  const { user, token, signOut } = useAuth()
  const sub = user?.sub
  const [sessions, setSessions] = useState<AuthSession[]>([])

  useEffect(() => {
    if (token && sub) setSessions(cachedAuthSessions(sub))
  }, [token, sub])

  async function disconnect(session: AuthSession) {
    if (session.is_current) return signOut()
    await endOnServer(revokeAuthSession(token ?? '', session.id))
    if (sub) forgetAuthSession(sub, session.id)
    setSessions((all) => all.filter((item) => item.id !== session.id))
  }

  return (
    <ConnectionSection title="Active sessions" count={sessions.length}>
      {sessions.length === 0 && <ConnectionNote>No active sessions found.</ConnectionNote>}
      {sessions.length > 0 && (
        <ul className="space-y-2">
          {sessions.map((session) => (
            <ConnectionCard
              key={session.id}
              icon={isPhone(session.device) ? <Smartphone size={18} /> : <Monitor size={18} />}
              title={
                [session.device?.replace(/ device$/, ''), session.browser, session.location]
                  .filter(Boolean)
                  .join(' · ') || 'Unknown device'
              }
              text={
                session.is_current
                  ? 'This device'
                  : `Last active ${moment(session.last_used_at * 1000)}`
              }
              warning={`Signed in ${moment(session.created_at * 1000)}. ${
                session.is_current
                  ? 'You will be signed out on this device.'
                  : 'It will be signed out of MyTracker.'
              }`}
              onDisconnect={() => disconnect(session)}
            />
          ))}
        </ul>
      )}
    </ConnectionSection>
  )
}
