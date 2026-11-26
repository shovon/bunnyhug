import * as React from "react"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"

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
function getCalendarDays(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first)
  start.setDate(1 - first.getDay())
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  )
}

interface CalendarProps {
  value?: Date
  onSelect: (date: Date) => void
  minDate?: Date
  maxDate?: Date
}

function Calendar({ value, onSelect, minDate, maxDate }: CalendarProps) {
  const [month, setMonth] = React.useState(() => value ?? new Date())
  const today = new Date()

  const shiftMonth = (delta: number) =>
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))

  const isDisabled = (d: Date) =>
    (minDate && d < startOfDay(minDate)) || (maxDate && d > startOfDay(maxDate))

  return (
    <div className="w-64 p-3" data-slot="calendar">
      <div className="mb-2 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => shiftMonth(-1)}
        >
          <ChevronLeft />
        </Button>
        <div className="text-sm font-medium" aria-live="polite">
          {month.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => shiftMonth(1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((d) => (
          <div key={d} className="text-xs text-muted-foreground">
            {d}
          </div>
        ))}
        {getCalendarDays(month).map((day) => {
          const selected = value ? isSameDay(day, value) : false
          const outside = day.getMonth() !== month.getMonth()
          return (
            <button
              key={day.toISOString()}
              type="button"
              disabled={!!isDisabled(day)}
              aria-label={day.toDateString()}
              aria-pressed={selected}
              onClick={() => onSelect(startOfDay(day))}
              className={cn(
                "size-8 rounded-md text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-30",
                outside && "text-muted-foreground opacity-60",
                isSameDay(day, today) && !selected && "border border-input",
                selected &&
                  "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
              )}
            >
              {day.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface DatePickerProps {
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  minDate?: Date
  maxDate?: Date
  disabled?: boolean
  className?: string
  id?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  minDate,
  maxDate,
  disabled,
  className,
  id,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative inline-block">
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-60 justify-start font-normal",
          !value && "text-muted-foreground",
          className
        )}
      >
        <CalendarIcon />
        {value
          ? value.toLocaleDateString(undefined, { dateStyle: "medium" })
          : placeholder}
      </Button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="absolute left-0 top-full z-50 mt-1 rounded-md border bg-popover text-popover-foreground shadow-md"
        >
          <Calendar
            value={value}
            minDate={minDate}
            maxDate={maxDate}
            onSelect={(d) => {
              onChange?.(d)
              setOpen(false)
            }}
          />
        </div>
      )}
    </div>
  )
}

export { DatePicker, Calendar }
