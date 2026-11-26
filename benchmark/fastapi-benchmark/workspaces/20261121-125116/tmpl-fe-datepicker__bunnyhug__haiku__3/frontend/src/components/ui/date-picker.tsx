import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  formatDate,
  formatMonthYear,
  getMonthGrid,
  isDayInRange,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  WEEKDAY_LABELS,
} from "@/lib/date"
import { cn } from "@/lib/utils"

export type DatePickerProps = {
  id?: string
  /** Selected day. `undefined` means nothing is selected. */
  value?: Date
  /** Receives a local start-of-day Date, or `undefined` when cleared. */
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  /** Inclusive lower bound (day granularity). */
  min?: Date
  /** Inclusive upper bound (day granularity). */
  max?: Date
  "aria-invalid"?: boolean
  className?: string
}

function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  min,
  max,
  "aria-invalid": ariaInvalid,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [viewMonth, setViewMonth] = React.useState(() =>
    startOfMonth(value ?? new Date())
  )
  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)

  const today = React.useMemo(() => startOfDay(new Date()), [])
  const weeks = React.useMemo(() => getMonthGrid(viewMonth), [viewMonth])

  const close = React.useCallback(() => setOpen(false), [])

  const toggle = () => {
    if (!open) setViewMonth(startOfMonth(value ?? new Date()))
    setOpen(!open)
  }

  React.useEffect(() => {
    if (!open) return

    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close()
        triggerRef.current?.focus()
      }
    }

    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open, close])

  const select = (date: Date) => {
    onChange?.(startOfDay(date))
    close()
    triggerRef.current?.focus()
  }

  return (
    <div ref={containerRef} className="relative inline-block w-full">
      <Button
        id={id}
        ref={triggerRef}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        onClick={toggle}
        data-slot="date-picker-trigger"
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground",
          className
        )}
      >
        <CalendarIcon />
        {value ? formatDate(value) : placeholder}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          data-slot="date-picker-content"
          className="bg-popover text-popover-foreground absolute left-0 z-50 mt-1 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => setViewMonth((m) => addMonths(m, -1))}
            >
              <ChevronLeftIcon />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {formatMonthYear(viewMonth)}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => setViewMonth((m) => addMonths(m, 1))}
            >
              <ChevronRightIcon />
            </Button>
          </div>

          <div role="grid" className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                role="columnheader"
                className="text-muted-foreground text-xs font-normal"
              >
                {label}
              </div>
            ))}

            {weeks.flat().map((date) => {
              const selected = value !== undefined && isSameDay(date, value)
              const inMonth = isSameMonth(date, viewMonth)
              const isToday = isSameDay(date, today)
              const enabled = isDayInRange(date, min, max)

              return (
                <button
                  key={date.getTime()}
                  type="button"
                  role="gridcell"
                  aria-label={formatDate(date)}
                  aria-pressed={selected}
                  aria-current={isToday ? "date" : undefined}
                  disabled={!enabled}
                  onClick={() => select(date)}
                  className={cn(
                    "size-8 rounded-md text-sm transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                    "disabled:pointer-events-none disabled:opacity-30",
                    !inMonth && "text-muted-foreground",
                    selected
                      ? "bg-primary text-primary-foreground hover:bg-primary/90"
                      : "hover:bg-accent hover:text-accent-foreground",
                    isToday && !selected && "border font-semibold"
                  )}
                >
                  {date.getDate()}
                </button>
              )
            })}
          </div>

          {value && (
            <div className="mt-2 flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange?.(undefined)
                  close()
                }}
              >
                Clear
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export { DatePicker }
