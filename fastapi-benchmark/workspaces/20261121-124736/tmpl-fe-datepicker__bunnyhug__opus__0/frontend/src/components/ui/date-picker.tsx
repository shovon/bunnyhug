import { CalendarIcon } from "lucide-react"
import * as React from "react"

import {
  type CalendarDate,
  clampToRange,
  formatISODate,
  fromLocalDate,
  isWithinRange,
  parseISODate,
  toUtcDate,
  type Weekday,
} from "@/lib/calendar-date"
import { cn } from "@/lib/utils"
import { Button } from "./button"
import { Calendar } from "./calendar"
import { Popover } from "./popover"

type DatePickerProps = Omit<
  React.ComponentProps<"button">,
  "value" | "defaultValue" | "onChange" | "children" | "type"
> & {
  /** ISO `YYYY-MM-DD`. Empty or unparseable values are treated as "no date". */
  value?: string | null
  onChange?: (value: string | undefined) => void
  placeholder?: string
  /** Inclusive ISO bounds. */
  min?: string
  max?: string
  isDateDisabled?: (date: CalendarDate) => boolean
  /** Show a "Clear" action when a date is selected. */
  clearable?: boolean
  /** Renders a hidden input so the value submits with native forms. */
  name?: string
  locale?: string
  weekStartsOn?: Weekday
  today?: CalendarDate
  formatDate?: (date: CalendarDate) => string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  min,
  max,
  isDateDisabled,
  clearable = false,
  name,
  locale,
  weekStartsOn,
  today,
  formatDate,
  className,
  disabled,
  ref,
  ...buttonProps
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  React.useImperativeHandle(ref, () => triggerRef.current as HTMLButtonElement)

  const selected = parseISODate(value)
  const range = { min: parseISODate(min), max: parseISODate(max) }
  const isDisabled = (d: CalendarDate) =>
    !isWithinRange(d, range) || (isDateDisabled?.(d) ?? false)

  const format =
    formatDate ??
    ((d: CalendarDate) =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(toUtcDate(d)))

  const close = (restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  const commit = (next: CalendarDate | undefined) => {
    onChange?.(next === undefined ? undefined : formatISODate(next))
    close(true)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next, reason) => {
        if (!next) close(reason === "escape")
      }}
      anchor={
        <>
          <Button
            {...buttonProps}
            ref={triggerRef}
            type="button"
            variant="outline"
            disabled={disabled}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-empty={selected === undefined || undefined}
            onClick={(e) => {
              buttonProps.onClick?.(e)
              if (!e.defaultPrevented) setOpen((o) => !o)
            }}
            className={cn(
              "w-full justify-start text-left font-normal data-[empty]:text-muted-foreground",
              className,
            )}
          >
            <CalendarIcon />
            <span className="truncate">
              {selected === undefined ? placeholder : format(selected)}
            </span>
          </Button>
          {name !== undefined && (
            <input
              type="hidden"
              name={name}
              value={selected === undefined ? "" : formatISODate(selected)}
              disabled={disabled}
            />
          )}
        </>
      }
      className="w-full"
      contentProps={{ role: "dialog", "aria-label": "Choose date" }}
    >
      <Calendar
        selected={selected}
        onSelect={commit}
        defaultMonth={clampToRange(today ?? fromLocalDate(new Date()), range)}
        isDateDisabled={isDisabled}
        weekStartsOn={weekStartsOn}
        locale={locale}
        today={today}
        autoFocus
      />
      {clearable && selected !== undefined && (
        <div className="border-t p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => commit(undefined)}
          >
            Clear
          </Button>
        </div>
      )}
    </Popover>
  )
}

export { DatePicker }
export type { DatePickerProps }
