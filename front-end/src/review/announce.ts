import type { Suggestion } from '@/db/types'

export interface Announcement {
  title: string
  text: string
}

/** What the message about newly arrived suggestions says. */
export function announcement(arrived: Pick<Suggestion, 'action' | 'source'>[]): Announcement {
  const sources = new Set(arrived.map((item) => item.source))
  const who = sources.size === 1 ? [...sources][0] : 'your AI assistants'
  const some = (thing: string) => `${arrived.length} new ${thing}${arrived.length === 1 ? '' : 's'}`
  // A suggested change or deletion isn't a new transaction.
  return arrived.every((item) => item.action === 'add')
    ? { title: some('transaction'), text: `Detected by ${who}` }
    : { title: some('suggestion'), text: `From ${who}` }
}
