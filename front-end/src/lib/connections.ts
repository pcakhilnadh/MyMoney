import { ApiError } from '@/auth/api'

/** Ends something on the server; one that is already gone there counts as ended. */
export async function endOnServer(request: Promise<unknown>): Promise<void> {
  try {
    await request
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** Short enough to fit beside the button. */
export const moment = (when: string | number) =>
  new Date(when).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
