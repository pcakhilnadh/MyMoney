import { ListFilter } from 'lucide-react'
import { Select } from '@/components/kit'

/** A small dropdown beside a list. It lights up while anything but the first option is chosen. */
export function FilterMenu<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <Select
      compact
      aria-label={label}
      icon={<ListFilter aria-hidden="true" size={13} className="shrink-0" />}
      options={options.map((option) => ({ value: option, label: option }))}
      value={value}
      onValueChange={(next) => onChange(next as T)}
      contentClassName="ledger-filter-menu"
      className={`ledger-key ledger-filter ${value === options[0] ? '' : 'ledger-key-on'}`}
    />
  )
}
