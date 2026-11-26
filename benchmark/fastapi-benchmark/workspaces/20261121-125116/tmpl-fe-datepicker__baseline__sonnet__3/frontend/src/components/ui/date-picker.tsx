import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Builds a 6-week grid (42 days) for the month containing `month`. */
function buildMonthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first)
  start.setDate(1 - first.getDay())
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  )
}

const formatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "long",
  day: "numeric",
})
const monthFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "long",
})

interface DatePickerProps {
  value?: Date | null
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  /** Earliest selectable date (inclusive). */
  minDate?: Date
  /** Latest selectable date (inclusive). */
  maxDate?: Date
  className?: string
  id?: string
  "aria-invalid"?: boolean
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  minDate,
  maxDate,
  className,
  id,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [month, setMonth] = React.useState<Date>(value ?? new Date())
  const containerRef = React.useRef<HTMLDivElement>(null)

  // Keep the visible month in sync with the value when opening.
  React.useEffect(() => {
    if (open) setMonth(value ?? new Date())
  }, [open, value])

  // Close on outside click or Escape.
  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const isDisabledDay = (d: Date) =>
    (minDate !== undefined && startOfDay(d) < startOfDay(minDate)) ||
    (maxDate !== undefined && startOfDay(d) > startOfDay(maxDate))

  const today = new Date()
  const days = buildMonthGrid(month)

  const shiftMonth = (delta: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1))

  return (
    <div ref={containerRef} className="relative inline-block w-full">
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        data-slot="date-picker-trigger"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-full justify-start text-left font-normal",
          !value && "text-muted-foreground",
          className
        )}
      >
        <CalendarIcon />
        {value ? formatter.format(value) : placeholder}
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
              size="icon"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {monthFormatter.format(month)}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight />
            </Button>
          </div>

          <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1">
            {days.map((day) => {
              const outside = day.getMonth() !== month.getMonth()
              const selected = !!value && isSameDay(day, value)
              const unavailable = isDisabledDay(day)
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  disabled={unavailable}
                  aria-pressed={selected}
                  aria-label={formatter.format(day)}
                  onClick={() => {
                    onChange?.(startOfDay(day))
                    setOpen(false)
                  }}
                  className={cn(
                    "mx-auto flex size-8 items-center justify-center rounded-md text-sm transition-colors",
                    "hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                    "disabled:pointer-events-none disabled:opacity-30",
                    outside && "text-muted-foreground opacity-60",
                    isSameDay(day, today) && !selected && "border border-input",
                    selected &&
                      "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground opacity-100"
                  )}
                >
                  {day.getDate()}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isDisabledDay(today)}
              onClick={() => {
                onChange?.(startOfDay(today))
                setOpen(false)
              }}
            >
              Today
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange?.(undefined)
                  setOpen(false)
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
export type { DatePickerProps }
