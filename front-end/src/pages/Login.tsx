import { Link, Navigate } from 'react-router-dom'
import { ListChecks, Utensils, Wallet } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import GoogleButton from '@/auth/GoogleButton'
import { BreathingScreen } from './Welcome'

// In the colours of the three dots in the app icon.
const AREAS = [
  {
    name: 'Money',
    text: 'Expenses, income, transfers and budgets.',
    icon: Wallet,
    color: '#76a8ff',
  },
  {
    name: 'Food',
    text: 'Meals and nutrition, day by day.',
    icon: Utensils,
    color: '#4ae3b5',
    status: 'Early access',
  },
  {
    name: 'Habits',
    text: 'Small routines, kept every day.',
    icon: ListChecks,
    color: '#a7a0ff',
    status: 'Coming soon',
  },
]

export default function Login() {
  const { user, ready } = useAuth()
  if (!ready) return <BreathingScreen />
  if (user) return <Navigate to="/welcome" replace />
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-between gap-10 px-8 py-12">
      <div className="flex items-center gap-3">
        <img src="/icon.svg" alt="" className="size-14" />
        <span className="text-xl font-bold">MyTracker</span>
      </div>
      <div className="space-y-7">
        <div className="space-y-3">
          <h1 className="text-[40px] leading-[1.05] font-extrabold tracking-tight">
            Manage your <span style={{ color: AREAS[0].color }}>money</span>,{' '}
            <span style={{ color: AREAS[1].color }}>food</span> and{' '}
            <span style={{ color: AREAS[2].color }}>habits</span>.
          </h1>
          <p className="text-base text-muted-foreground">Your day in one place. Works offline.</p>
        </div>
        <ul className="space-y-4">
          {AREAS.map(({ name, text, icon: Icon, color, status }) => (
            <li key={name} className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-2xl"
                style={{ color, backgroundColor: `${color}1f` }}
              >
                <Icon size={21} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="flex items-center gap-2 font-semibold">
                  {name}
                  {status && (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {status}
                    </span>
                  )}
                </h2>
                <p className="text-sm text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-3">
        <GoogleButton />
        <p className="text-xs text-muted-foreground">
          Your sign-in stays active on this device until you sign out. By signing in you agree to
          the{' '}
          <Link to="/privacy" className="underline underline-offset-2 hover:text-primary">
            privacy policy
          </Link>
          .
        </p>
        <p className="text-xs text-muted-foreground">
          Using Claude or ChatGPT?{' '}
          <Link to="/mcp" className="underline underline-offset-2 hover:text-primary">
            See how to connect it
          </Link>
          .
        </p>
      </div>
    </div>
  )
}
