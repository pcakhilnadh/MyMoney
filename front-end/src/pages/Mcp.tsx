import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, Copy } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { Card, SectionTitle } from '@/components/kit'
import {
  EXAMPLES,
  GUIDES,
  MCP_ADDRESS,
  PAGE,
  PRIVACY,
  QUESTIONS,
  STEPS,
  type Guide,
} from '@/content/mcp'
import { BackButton } from '@/nav/BackButton'

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <button
      type="button"
      aria-label={copied ? 'Copied' : label}
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(
          () => setCopied(true),
          (error: unknown) => console.error('Unable to copy', error),
        )
      }
      className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-primary hover:bg-muted/50"
    >
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

function CopyLine({ text, label }: { text: string; label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/30 py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 text-sm wrap-anywhere select-all">{text}</code>
      <CopyButton text={text} label={label} />
    </div>
  )
}

/** Text in which **this** is bold. */
function Rich({ text }: { text: string }) {
  return text.split('**').map((part, index) =>
    index % 2 ? (
      <b key={index} className="font-semibold text-foreground">
        {part}
      </b>
    ) : (
      part
    ),
  )
}

function Steps({ guide }: { guide: Guide }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{guide.name}</span>
          <span className="block text-xs text-muted-foreground">{guide.note}</span>
        </span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <ol className="list-decimal space-y-2 pr-4 pb-4 pl-9 text-sm leading-relaxed text-muted-foreground">
        {guide.steps.map((step) => (
          <li key={step.text}>
            <Rich text={step.text} />
            {step.copy && (
              <div className="mt-2 text-foreground">
                <CopyLine text={step.copy.text} label={step.copy.label} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </details>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5" aria-label={title}>
      <div className="px-1">
        <SectionTitle>{title}</SectionTitle>
      </div>
      {children}
    </section>
  )
}

/** Public, like the privacy policy: anyone can read how connecting works before signing up. */
export default function Mcp() {
  const { user } = useAuth()

  useEffect(() => {
    const before = document.title
    document.title = PAGE.title
    return () => {
      document.title = before === PAGE.title ? 'MyTracker' : before
    }
  }, [])

  return (
    <div className="mx-auto min-h-screen max-w-md space-y-5 px-5 pt-6 pb-16">
      <BackButton fallback="/personal" />
      <header className="space-y-1.5">
        <p className="text-xs font-semibold text-primary">MyTracker MCP</p>
        <h1 className="text-2xl font-bold tracking-tight">{PAGE.heading}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{PAGE.intro}</p>
      </header>

      <Section title="Get started in 5 steps">
        <Card className="cyber-panel">
          <ol className="space-y-5">
            {STEPS.map(({ title, text, copy }, index) => (
              <li key={title} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-primary"
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium">{title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    <Rich text={text} />
                  </p>
                  {copy && (
                    <div className="mt-2">
                      <CopyLine text={copy.text} label={copy.label} />
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </Section>

      {!user && (
        <p className="px-1 text-sm text-muted-foreground">
          New to MyTracker?{' '}
          <Link to="/login" className="font-medium text-primary underline-offset-2 hover:underline">
            Sign in to the app
          </Link>{' '}
          once before you connect an assistant.
        </p>
      )}

      <Section title="Address">
        <CopyLine text={MCP_ADDRESS} label="Copy address" />
      </Section>

      <Section title="How to connect">
        <Card className="cyber-panel divide-y divide-border/60 p-0">
          {GUIDES.map((guide) => (
            <Steps key={guide.name} guide={guide} />
          ))}
        </Card>
      </Section>

      <Section title="Examples">
        <Card className="cyber-panel space-y-4">
          {EXAMPLES.map(({ title, questions }) => (
            <div key={title} className="space-y-1.5">
              <h3 className="text-sm font-medium">{title}</h3>
              <ul className="space-y-1 text-sm leading-relaxed text-muted-foreground">
                {questions.map((question) => (
                  <li key={question}>“{question}”</li>
                ))}
              </ul>
            </div>
          ))}
        </Card>
      </Section>

      <Section title="Common questions">
        <Card className="cyber-panel space-y-4">
          {QUESTIONS.map(({ question, answer }) => (
            <div key={question} className="space-y-1">
              <h3 className="text-sm font-medium">{question}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{answer}</p>
            </div>
          ))}
        </Card>
      </Section>

      <p className="px-1 text-xs leading-relaxed text-muted-foreground">
        {PRIVACY}{' '}
        <Link to="/privacy" className="font-medium text-primary underline-offset-2 hover:underline">
          Privacy policy
        </Link>
      </p>
    </div>
  )
}
