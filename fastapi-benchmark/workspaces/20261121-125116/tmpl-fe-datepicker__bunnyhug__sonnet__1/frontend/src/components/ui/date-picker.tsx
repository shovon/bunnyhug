import { ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  buildMonthGrid,
  isSameDay,
  parseISODate,
  toISODate,
} from "@/lib/calendar"
import { cn } from "@/lib/utils"

interface DatePickerProps {
  /** Selected date. */
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  /** Inclusive bounds. */
  min?: Date
  max?: Date
  disabled?: boolean
  locale?: string
  weekStartsOn?: number
  id?: string
  className?: string
  "aria-invalid"?: boolean
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  min,
  max,
  disabled,
  locale,
  weekStartsOn = 0,
  id,
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [viewMonth, setViewMonth] = React.useState(() =>
    addMonths(value ?? new Date(), 0),
  )
  const rootRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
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

  const weeks = buildMonthGrid(
    viewMonth.getFullYear(),
    viewMonth.getMonth(),
    weekStartsOn,
  )
  const dayFormat = new Intl.DateTimeFormat(locale, { weekday: "short" })
  const weekdayLabels = weeks[0].map((d) => dayFormat.format(d))
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(viewMonth)
  const valueLabel = value
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(value)
    : undefined

  const isOutOfRange = (d: Date) =>
    (min !== undefined && toISODate(d) < toISODate(min)) ||
    (max !== undefined && toISODate(d) > toISODate(max))

  const select = (d: Date) => {
    onChange?.(d)
    setOpen(false)
  }

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        data-slot="date-picker-trigger"
        className={cn(
          "w-full justify-start font-normal",
          !valueLabel && "text-muted-foreground",
        )}
        onClick={() => {
          if (!open && value) setViewMonth(addMonths(value, 0))
          setOpen((o) => !o)
        }}
      >
        {valueLabel ?? placeholder}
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
              onClick={() => setViewMonth(addMonths(viewMonth, -1))}
            >
              <ChevronLeft />
            </Button>
            <span aria-live="polite" className="text-sm font-medium">
              {monthLabel}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => setViewMonth(addMonths(viewMonth, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {weekdayLabels.map((label, i) => (
              <span
                key={i}
                className="text-muted-foreground text-xs font-medium"
              >
                {label}
              </span>
            ))}
            {weeks.flat().map((day) => {
              const outside = day.getMonth() !== viewMonth.getMonth()
              const selected = value !== undefined && isSameDay(day, value)
              return (
                <Button
                  key={toISODate(day)}
                  type="button"
                  size="icon"
                  variant={selected ? "default" : "ghost"}
                  disabled={isOutOfRange(day)}
                  aria-pressed={selected}
                  aria-label={toISODate(day)}
                  className={cn(
                    "size-8 text-sm font-normal",
                    outside && !selected && "text-muted-foreground opacity-50",
                  )}
                  onClick={() => select(day)}
                >
                  {day.getDate()}
                </Button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker, parseISODate, toISODate }
