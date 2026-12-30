import { useEffect, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Download } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { apiFile } from '@/auth/api'
import { PdfPreview } from '@/components/PdfPreview'
import { Button } from '@/components/kit'
import { BottomSheet } from '@/components/kit/BottomSheet'
import { budgetsRepo, transactionsRepo } from '@/db/repos'
import { categoryBudgets, findTotalBudget } from '@/lib/budget'
import { formatDay, reportRange, type ReportPeriod } from '@/lib/report-period'
import { currentDay } from '@/lib/summary'
import { txDay } from '@/lib/transaction-time'
import { useSendPendingChanges } from '@/sync/useSendPendingChanges'

const OFFLINE = 'You’re offline. Connect to the internet to make the report.'

/** The Export button on the Budgets page, with the options it opens. */
export function BudgetExport() {
  const [open, setOpen] = useState(false)
  const budgets = useLiveQuery(() => budgetsRepo.list(), [])
  const hasBudget = !!budgets && !!findTotalBudget(budgets)
  const hasAllocation = !!budgets && categoryBudgets(budgets).length > 0
  const close = () => setOpen(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-br from-[#2a3260] to-[#1a2147] px-3 py-2 text-xs font-semibold shadow-[3px_3px_8px_rgba(0,0,0,0.5),-1px_-1px_4px_rgba(148,176,255,0.1),inset_0_1px_0_rgba(255,255,255,0.1)] transition-[transform,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none active:scale-95"
      >
        <Download size={14} aria-hidden="true" />
        Export
      </button>
      {open &&
        budgets &&
        (hasBudget && hasAllocation ? (
          <ExportSheet onClose={close} />
        ) : (
          <SetUpFirst hasBudget={hasBudget} hasAllocation={hasAllocation} onClose={close} />
        ))}
    </>
  )
}

/** The report compares spending with budgets, so it asks for those first. */
function SetUpFirst({
  hasBudget,
  hasAllocation,
  onClose,
}: {
  hasBudget: boolean
  hasAllocation: boolean
  onClose: () => void
}) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const steps = [
    {
      done: hasBudget,
      title: 'Set your monthly budget',
      text: 'Your spending limit.',
      button: 'Set budget',
      path: '/money/budgets/edit?total=1',
    },
    {
      done: hasAllocation,
      title: 'Allocate to a category',
      text: 'At least one category.',
      button: 'Allocate',
      path: '/money/budgets/allocate',
    },
  ]
  return (
    <BottomSheet
      title="Export budget report"
      description="Set these up first to get your report."
      onClose={onClose}
    >
      <ol className="space-y-2">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="flex min-h-16 items-center gap-3 rounded-2xl border border-white/10 px-3.5 py-2.5"
          >
            <span
              aria-hidden="true"
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${step.done ? 'bg-positive/15 text-positive' : 'bg-primary/15 text-primary'}`}
            >
              {step.done ? <Check size={15} strokeWidth={2.6} /> : index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{step.title}</p>
              <p className="text-xs text-muted-foreground">{step.text}</p>
            </div>
            {step.done ? (
              <span className="w-24 shrink-0 text-center text-sm font-semibold text-positive">
                Done
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  if (pathname !== step.path) void navigate(step.path)
                }}
                className="h-9 w-24 shrink-0 rounded-lg bg-[#4b8bff] text-sm font-semibold text-[#08101f] focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
              >
                {step.button}
              </button>
            )}
          </li>
        ))}
      </ol>
    </BottomSheet>
  )
}

/** Two steps: choose the period, then look at the report and download it if wanted. */
function ExportSheet({ onClose }: { onClose: () => void }) {
  const { token, user } = useAuth()
  // The server makes the report, so everything on this device has to reach it first.
  const sendPendingChanges = useSendPendingChanges()
  const today = currentDay()
  const thisYear = Number(today.slice(0, 4))
  const [period, setPeriod] = useState<ReportPeriod>('year')
  const [year, setYear] = useState(thisYear)
  const [firstYear, setFirstYear] = useState(thisYear)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [report, setReport] = useState<{ file: Blob; name: string } | null>(null)

  const range = reportRange(period, today, year)

  // Offer every year back to the first transaction.
  useEffect(() => {
    let active = true
    void transactionsRepo.list().then((all) => {
      const years = all.map((t) => Number(txDay(t.transaction_date).slice(0, 4)))
      const first = years.reduce((min, y) => (y > 1999 ? Math.min(min, y) : min), thisYear)
      if (active) setFirstYear(first)
    })
    return () => {
      active = false
    }
  }, [thisYear])

  async function makeReport() {
    setFailure('')
    if (!navigator.onLine) {
      setFailure(OFFLINE)
      return
    }
    setBusy(true)
    try {
      if (!(await sendPendingChanges())) {
        setFailure(
          'Some recent changes haven’t synced yet, so the report would miss them. Try again.',
        )
        return
      }
      const file = await apiFile('/money/reports/budget', token ?? '', {
        method: 'POST',
        body: JSON.stringify({
          period,
          ...range,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          name: user?.name?.slice(0, 120) || null,
        }),
      })
      const name =
        period === 'year' ? String(year) : period === 'month' ? range.start.slice(0, 7) : null
      setReport({
        file,
        name: `MyTracker budget ${name ?? `${range.start} to ${range.end}`}.pdf`,
      })
    } catch (error) {
      console.error('Unable to export the budget report', error)
      // fetch rejects with a TypeError when the server can't be reached.
      setFailure(error instanceof TypeError ? OFFLINE : 'The report couldn’t be made. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const option = (value: ReportPeriod, label: string, extra?: ReactNode) => (
    <div className="relative flex min-h-[50px] items-center gap-3 rounded-2xl border border-white/10 px-3.5 has-[input:checked]:border-primary has-[input:checked]:bg-primary/15">
      <label className="flex flex-1 cursor-pointer items-center gap-3 self-stretch text-sm font-medium">
        <input
          type="radio"
          name="report-period"
          value={value}
          checked={period === value}
          onChange={() => setPeriod(value)}
          className="size-[18px] accent-primary"
        />
        {label}
      </label>
      {extra}
    </div>
  )

  const covers = `${formatDay(range.start)} to ${formatDay(range.end)}`

  if (report)
    return (
      <BottomSheet
        // A new sheet per step, so focus moves to it.
        key="report"
        title="Budget report"
        description={covers}
        tall
        onBack={() => setReport(null)}
        onClose={onClose}
        footer={
          <Button className="w-full" onClick={() => save(report.file, report.name)}>
            <Download size={16} aria-hidden="true" />
            Download PDF
          </Button>
        }
      >
        <PdfPreview file={report.file} />
      </BottomSheet>
    )

  return (
    <BottomSheet
      key="options"
      title="Export budget report"
      description="See the report first, then download it."
      locked={busy}
      onClose={onClose}
      footer={
        <Button className="w-full" disabled={busy} onClick={() => void makeReport()}>
          {busy ? 'Making the report…' : 'View report'}
        </Button>
      }
    >
      <div className="space-y-4">
        <fieldset disabled={busy} className="space-y-2">
          <legend className="mb-2 text-sm text-muted-foreground">Period</legend>
          {option(
            'year',
            'Calendar year',
            <select
              aria-label="Year"
              value={year}
              onChange={(event) => {
                setYear(Number(event.target.value))
                setPeriod('year')
              }}
              className="rounded-lg border border-white/15 bg-[#0d1220] px-2 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
            >
              {Array.from({ length: thisYear - firstYear + 1 }, (_, i) => thisYear - i).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>,
          )}
          {option('month', 'This month')}
          {option('quarter', 'Last 3 months')}
        </fieldset>
        <p role="status" className="text-sm">
          Report covers {covers}
        </p>
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
      </div>
    </BottomSheet>
  )
}

function save(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Safari still reads the file just after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
