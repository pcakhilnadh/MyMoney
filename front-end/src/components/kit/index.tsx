import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { cn } from '@/lib/utils'
import { currencySymbol } from '@/lib/currency'
import { formatCompactMinor, formatMinor, normalizeMoneyInput, toMinor } from '@/lib/money'
import { useCurrency } from '@/money/CurrencyContext'
import {
  Select as SelectRoot,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export { Button } from '@/components/ui/button'
export { MetalActionButton, MetalBadge, MetalCard } from './MetalCard'
export { SegmentedControl } from '../SegmentedControl'
export { CategoryCombobox } from './CategoryCombobox'

export function RequiredMark() {
  return (
    <span aria-hidden="true" className="ml-0.5 text-destructive">
      *
    </span>
  )
}

/** Labelled form row with a required `*` marker, plus an inline error or hint line. */
export function Field({
  label,
  required = false,
  optional = false,
  error,
  hint,
  children,
}: {
  label: string
  required?: boolean
  optional?: boolean
  error?: string | null
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <label className="block space-y-1.5">
        <span className="label">
          {label}
          {required && <RequiredMark />}
          {optional && <span className="ml-1 font-normal normal-case opacity-70">(optional)</span>}
        </span>
        {children}
      </label>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

export function AddIconButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="gloss flex size-10 shrink-0 items-center justify-center rounded-full text-primary-foreground transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Plus size={21} />
    </button>
  )
}

export function Card({
  children,
  className = '',
  hero = false,
}: {
  children: ReactNode
  className?: string
  hero?: boolean
}) {
  return (
    <div className={cn('rounded-card p-5', hero ? 'hero' : 'surface', className)}>{children}</div>
  )
}

export function Input({ className = '', ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn('field', className)} {...p} />
}

export function Select({
  options,
  value,
  onValueChange,
  placeholder,
  disabled = false,
  required = false,
  className,
  alignItemWithTrigger = true,
  container,
  contentClassName,
  'aria-label': ariaLabel,
}: {
  options: readonly { value: string; label: ReactNode; disabled?: boolean }[]
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  className?: string
  alignItemWithTrigger?: boolean
  /** Open the list inside this element (e.g. a themed sheet) instead of the page body. */
  container?: HTMLElement | null
  contentClassName?: string
  'aria-label'?: string
}) {
  const items = options.map((option) => ({ value: option.value, label: option.label }))

  return (
    <SelectRoot
      items={items}
      value={value || null}
      onValueChange={(next) => onValueChange(next ?? '')}
      disabled={disabled}
      required={required}
    >
      <SelectTrigger className={className} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={alignItemWithTrigger}
        container={container}
        className={contentClassName}
      >
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  )
}

export function AutocompleteInput({
  value,
  onChange,
  options,
  placeholder,
  'aria-label': ariaLabel,
}: {
  value: string
  onChange: (value: string) => void
  options: readonly string[]
  placeholder?: string
  'aria-label': string
}) {
  const suggestions = [...new Set(options.filter(Boolean))]
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const filteredSuggestions = suggestions.filter((suggestion) =>
    suggestion.toLowerCase().includes(value.trim().toLowerCase()),
  )

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && filteredSuggestions.length > 0) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((current) => (current + 1) % filteredSuggestions.length)
    } else if (event.key === 'ArrowUp' && filteredSuggestions.length > 0) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((current) => (current <= 0 ? filteredSuggestions.length - 1 : current - 1))
    } else if (event.key === 'Enter' && open && activeIndex >= 0) {
      event.preventDefault()
      onChange(filteredSuggestions[activeIndex])
      setOpen(false)
      setActiveIndex(-1)
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      setActiveIndex(-1)
    }
  }

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(false)
          setActiveIndex(-1)
        }
      }}
    >
      <div className="relative">
        <input
          ref={inputRef}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          aria-activedescendant={
            open && activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
          }
          placeholder={placeholder}
          role="combobox"
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
            setActiveIndex(-1)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          className="field pr-11"
        />
        <button
          type="button"
          aria-label="Show suggestions"
          aria-controls={open ? listId : undefined}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="absolute top-1/2 right-4 flex -translate-y-1/2 items-center justify-center text-muted-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setOpen((current) => !current)
            inputRef.current?.focus()
          }}
        >
          <ChevronDown aria-hidden="true" size={18} />
        </button>
      </div>
      {open && (
        <div
          id={listId}
          role="listbox"
          className="surface field-menu absolute top-full z-50 mt-1.5 max-h-60 w-full overflow-y-auto rounded-2xl p-1.5 text-popover-foreground"
        >
          {filteredSuggestions.length > 0 ? (
            filteredSuggestions.map((suggestion, index) => (
              <div
                key={suggestion}
                id={`${listId}-option-${index}`}
                role="option"
                aria-selected={value === suggestion}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-foreground',
                  activeIndex === index ? 'bg-primary/15' : 'hover:bg-primary/10',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(suggestion)
                  setOpen(false)
                  setActiveIndex(-1)
                }}
              >
                {suggestion}
                {value === suggestion && (
                  <Check aria-hidden="true" className="ml-auto text-primary" size={16} />
                )}
              </div>
            ))
          ) : (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              No saved matches. Your entry will still be used.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="mb-1">
      <h1 className="text-[28px] leading-tight font-bold">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
    </header>
  )
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="label px-1">{children}</h2>
}

/** Controlled amount input. `value` is stored in minor currency units. */
export function CurrencyInput({
  value,
  onChange,
  label = 'Amount',
  required = false,
  error,
  onBlur,
}: {
  value: number
  onChange: (minor: number) => void
  label?: string
  required?: boolean
  error?: string | null
  onBlur?: () => void
}) {
  const { currency } = useCurrency()
  const formatValue = (minor: number) => (minor ? (minor / 100).toFixed(2) : '')
  const [rawValue, setRawValue] = useState(() => formatValue(value))
  const lastReportedValue = useRef(value)

  useEffect(() => {
    if (value !== lastReportedValue.current) setRawValue(formatValue(value))
    lastReportedValue.current = value
  }, [value])

  return (
    <div className="space-y-1.5">
      <label className="block space-y-1.5">
        <span className="label">
          {label}
          {required && <RequiredMark />}
        </span>
        <div
          className={cn(
            'field flex items-center gap-2 !py-3 focus-within:!border-primary',
            error && '!border-destructive',
          )}
        >
          <span className="text-2xl font-semibold text-muted-foreground">
            {currencySymbol(currency)}
          </span>
          <input
            inputMode="decimal"
            aria-required={required || undefined}
            aria-invalid={error ? true : undefined}
            className="money w-full bg-transparent text-3xl font-bold outline-none placeholder:text-[#3d3d4a]"
            value={rawValue}
            placeholder="0"
            onBlur={onBlur}
            onChange={(e) => {
              const next = normalizeMoneyInput(e.target.value)
              const minor = toMinor(next)
              setRawValue(next)
              lastReportedValue.current = minor
              onChange(minor)
            }}
          />
        </div>
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export function CategorySelector({
  value,
  onChange,
  options = [],
  label = 'Category',
}: {
  value: string | null
  onChange: (v: string) => void
  options?: readonly string[]
  label?: string
}) {
  const sortedOptions = [...options].sort((a, b) => a.localeCompare(b))

  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-2">
        {sortedOptions.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={cn(
              'rounded-full border px-4 py-2 text-sm font-medium transition-colors',
              c === value
                ? 'gloss border-transparent text-primary-foreground'
                : 'border-border bg-card text-muted-foreground',
            )}
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  )
}

export function DatePicker({
  value,
  onChange,
  label = 'Date',
  required = false,
  max,
}: {
  value: string
  onChange: (isoDate: string) => void
  label?: string
  required?: boolean
  max?: string
}) {
  return (
    <Field label={label} required={required} error={required && !value ? 'Pick a date.' : null}>
      <input
        type="date"
        value={value}
        max={max}
        required={required}
        onChange={(e) => onChange(e.target.value)}
        className="field"
      />
    </Field>
  )
}

export function ListItem({
  icon,
  title,
  subtitle,
  trailing,
  to,
}: {
  icon?: ReactNode
  title: string
  subtitle?: string
  trailing?: ReactNode
  /** Makes the row (apart from `trailing`) a link. */
  to?: string
}) {
  const body = (
    <>
      {icon && (
        <div className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary">
          {icon}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        {subtitle && <div className="truncate text-sm text-muted-foreground">{subtitle}</div>}
      </div>
    </>
  )
  return (
    <div className="surface flex items-center gap-3 rounded-2xl px-4 py-3.5">
      {to ? (
        <Link
          to={to}
          className="-my-3.5 -ml-4 flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3.5 pl-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {body}
          <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        </Link>
      ) : (
        body
      )}
      {trailing && <div className="money font-semibold">{trailing}</div>}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{children}</p>
}

export type ChartPoint = { name: string; value: number }
const PALETTE = ['#7c6cff', '#4ae3b5', '#ffb86b', '#ff6b7a', '#5cc8ff', '#c58bff']
const TIP = {
  contentStyle: {
    background: '#1a1a23',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 12,
    color: '#f4f4f8',
    fontSize: 12,
  },
  cursor: { fill: 'rgba(255,255,255,0.04)' },
}

const BAR_OVER = '#d9797f'

/** Paging for a chart's window: a range label and previous / next controls. */
export type ChartPaging = {
  label: string
  onPrev: () => void
  onNext: () => void
  canPrev: boolean
  canNext: boolean
}

const pageButton =
  'grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground disabled:pointer-events-none disabled:opacity-30'

/**
 * Bar chart of monthly values. When `budget` (same units as `data`) is given, a faint
 * budget line is drawn and months that went over it are tinted. Tapping a month shows
 * its amount in the header; the latest month is shown first. `paging` adds ‹ › controls.
 */
export function BarChartCard({
  title,
  data,
  budget,
  paging,
}: {
  title: string
  data: ChartPoint[]
  budget?: number | null
  paging?: ChartPaging
}) {
  const { currency } = useCurrency()
  const [selected, setSelected] = useState(data.length - 1)
  const hasBudget = budget != null && budget > 0
  const max = Math.max(...data.map((p) => p.value), hasBudget ? budget : 0) * 1.08 || 1
  const active = data[Math.min(selected, data.length - 1)]
  const fmt = (value: number) => formatCompactMinor(Math.round(value * 100), currency)
  const activeOver = hasBudget && active && active.value > budget

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="label">{title}</div>
        {paging && (
          <div className="-my-1 -mr-2 flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              aria-label="Previous 6 months"
              disabled={!paging.canPrev}
              onClick={paging.onPrev}
              className={pageButton}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="text-[11px] whitespace-nowrap text-muted-foreground">
              {paging.label}
            </span>
            <button
              type="button"
              aria-label="Next 6 months"
              disabled={!paging.canNext}
              onClick={paging.onNext}
              className={pageButton}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {active && (
        <p className="-mt-1.5 truncate text-sm">
          <span className="text-muted-foreground">{active.name} </span>
          <span className="money font-semibold">{fmt(active.value)}</span>
          {hasBudget && active.value > 0 && (
            <span
              className="text-xs"
              style={{ color: activeOver ? '#f2a0a6' : 'var(--muted-foreground)' }}
            >
              {' · '}
              {fmt(Math.abs(active.value - budget))} {activeOver ? 'over' : 'under'}
            </span>
          )}
        </p>
      )}
      <div role="group" aria-label={`${title} spending by month`}>
        <div className="relative h-32">
          {hasBudget && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#e6c879]/45"
              style={{ bottom: `${(budget / max) * 100}%` }}
            >
              <span className="absolute right-0 bottom-0.5 text-[10px] text-[#e6c879]/80">
                Budget {fmt(budget)}
              </span>
            </div>
          )}
          <div className="flex h-full items-end gap-3">
            {data.map((point, i) => {
              const isActive = point === active
              const over = hasBudget && point.value > budget
              const color = over ? BAR_OVER : 'var(--primary)'
              return (
                <button
                  key={point.name}
                  type="button"
                  aria-label={`${point.name}: ${fmt(point.value)}${over ? ', over budget' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => setSelected(i)}
                  onMouseEnter={() => setSelected(i)}
                  className="flex h-full flex-1 items-end justify-center rounded-md outline-none focus-visible:ring-1 focus-visible:ring-white/30"
                >
                  {point.value > 0 && (
                    <span
                      className="block w-full max-w-7 rounded-t-[4px] transition-opacity"
                      style={{
                        height: `${Math.max((point.value / max) * 100, 2)}%`,
                        background: color,
                        opacity: isActive ? 1 : 0.4,
                      }}
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>
        <div aria-hidden="true" className="mt-1.5 flex gap-3">
          {data.map((point) => (
            <span
              key={point.name}
              className={cn(
                'flex-1 text-center text-[11px]',
                point === active ? 'font-semibold text-foreground' : 'text-muted-foreground',
              )}
            >
              {point.name}
            </span>
          ))}
        </div>
      </div>
    </Card>
  )
}

export function DonutChartCard({ title, data }: { title: string; data: ChartPoint[] }) {
  const { currency } = useCurrency()
  return (
    <Card>
      <div className="label mb-3">{title}</div>
      <div className="flex items-center gap-4">
        <ResponsiveContainer width="50%" height={150}>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius={42}
              outerRadius={68}
              paddingAngle={3}
              stroke="none"
            >
              {data.map((_, i) => (
                <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip
              {...TIP}
              formatter={(value) => formatMinor(Math.round(Number(value) * 100), currency)}
            />
          </PieChart>
        </ResponsiveContainer>
        <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
          {data.slice(0, 6).map((d, i) => (
            <li key={d.name} className="flex items-center gap-2">
              <span
                className="size-2.5 rounded-full"
                style={{ background: PALETTE[i % PALETTE.length] }}
              />
              <span className="truncate text-muted-foreground">{d.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}
