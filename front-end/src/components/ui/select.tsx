import type { ReactNode } from 'react'
import { Combobox } from '@base-ui/react/combobox'
import { Select as SelectPrimitive } from '@base-ui/react/select'
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react'
import { cn } from 'cn'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectListProps {
  options: readonly SelectOption[]
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  className?: string
  contentClassName?: string
  /** Shown before the value. */
  icon?: ReactNode
  container?: HTMLElement | null
  triggerRef?: (trigger: HTMLElement | null) => void
  'aria-label'?: string
}

const TRIGGER =
  'field select-field flex items-center justify-between gap-2 text-left select-none data-placeholder:text-muted-foreground'
const ROW = 'menu-row data-disabled:pointer-events-none data-disabled:opacity-50'
const arrow = (
  <ChevronDownIcon
    aria-hidden="true"
    className="menu-arrow size-4 shrink-0 text-muted-foreground"
  />
)
const check = (
  <span className="menu-check">
    <CheckIcon className="size-4" />
  </span>
)

/** A short list. */
export function PlainSelect({
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  required,
  className,
  contentClassName,
  icon,
  container,
  triggerRef,
  'aria-label': ariaLabel,
}: SelectListProps) {
  return (
    <SelectPrimitive.Root
      items={options}
      value={value || null}
      onValueChange={(next) => onValueChange(next ?? '')}
      disabled={disabled}
      required={required}
    >
      <SelectPrimitive.Trigger
        ref={triggerRef}
        data-slot="select-trigger"
        aria-label={ariaLabel}
        className={cn(TRIGGER, className)}
      >
        {icon}
        <SelectPrimitive.Value placeholder={placeholder} className="min-w-0 flex-1 truncate" />
        {arrow}
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal container={container}>
        <SelectPrimitive.Positioner
          alignItemWithTrigger={false}
          className="z-50 w-(--anchor-width)"
        >
          <SelectPrimitive.Popup
            data-slot="select-content"
            className={cn('menu max-h-(--available-height) outline-none', contentClassName)}
          >
            <SelectPrimitive.List className="menu-list">
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className={ROW}
                >
                  <SelectPrimitive.ItemText className="min-w-0 flex-1">
                    {option.label}
                  </SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator render={check} />
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}

/** A longer list, with a box that narrows it as you type. */
export function SearchSelect({
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  required,
  className,
  contentClassName,
  icon,
  container,
  triggerRef,
  'aria-label': ariaLabel,
}: SelectListProps) {
  const selected = options.find((option) => option.value === value) ?? null
  return (
    <Combobox.Root
      items={options}
      value={selected}
      onValueChange={(next) => onValueChange(next?.value ?? '')}
      isItemEqualToValue={(a, b) => a.value === b.value}
      autoHighlight
      disabled={disabled}
      required={required}
    >
      <Combobox.Trigger
        ref={triggerRef}
        data-slot="select-trigger"
        aria-label={ariaLabel}
        className={cn(TRIGGER, className)}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? placeholder}</span>
        {arrow}
      </Combobox.Trigger>
      <Combobox.Portal container={container}>
        <Combobox.Positioner className="z-50 w-(--anchor-width)">
          <Combobox.Popup
            data-slot="select-content"
            className={cn('menu max-h-(--available-height) outline-none', contentClassName)}
          >
            <div className="menu-search">
              <SearchIcon aria-hidden="true" className="size-4 shrink-0" />
              <Combobox.Input aria-label="Search the list" placeholder="Search" />
            </div>
            <Combobox.Empty>
              <p className="menu-row pointer-events-none text-muted-foreground">No match</p>
            </Combobox.Empty>
            <Combobox.List className="menu-list">
              {(option: SelectOption) => (
                <Combobox.Item
                  key={option.value}
                  value={option}
                  disabled={option.disabled}
                  className={ROW}
                >
                  <span className="min-w-0 flex-1">{option.label}</span>
                  <Combobox.ItemIndicator render={check} />
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}
