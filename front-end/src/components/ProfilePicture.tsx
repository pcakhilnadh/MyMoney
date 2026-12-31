import { useState } from 'react'
import { User } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'

/** The user's Google picture, or a plain figure without one. Its size comes from around it. */
export function ProfilePicture({ iconSize }: { iconSize: number }) {
  const picture = useAuth().user?.picture
  const [failedPicture, setFailedPicture] = useState<string | null>(null)
  return picture && picture !== failedPicture ? (
    <img
      src={picture}
      alt=""
      aria-hidden="true"
      referrerPolicy="no-referrer"
      onError={() => setFailedPicture(picture)}
      className="size-full object-cover"
    />
  ) : (
    <User size={iconSize} aria-hidden="true" />
  )
}
