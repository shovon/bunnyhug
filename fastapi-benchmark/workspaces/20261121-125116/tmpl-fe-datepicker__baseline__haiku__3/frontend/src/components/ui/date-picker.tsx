import * as React from "react"
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// All date math uses local calendar days (year/month/day), never UTC, so a
// picked date does not shift by a day depending on the user's timezone.

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function toDayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

// Six weeks (42 cells) starting on Sunday, so the grid height never changes.
function getCalendarDays(month: Date): Date[] {
  const first = startOfMonth(month)
  return Array.from(
    { length: 42 },
    (_, i) =>
      new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + i)
  )
}

function getWeekdayLabels(): string[] {
  // 2024-01-07 is a Sunday.
  const formatter = new Intl.DateTimeFormat(undefined, { weekday: "short" })
  return Array.from({ length: 7 }, (_, i) =>
    formatter.format(new Date(2024, 0, 7 + i))
  )
}

export interface DatePickerProps {
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  /** Earliest selectable day (inclusive). */
  min?: Date
  /** Latest selectable day (inclusive). */
  max?: Date
  id?: string
  className?: string
  "aria-invalid"?: boolean
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  min,
  max,
  id,
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [viewMonth, setViewMonth] = React.useState<Date>(() =>
    startOfMonth(value ?? new Date())
  )
  // The day that receives keyboard focus inside the grid (roving tabindex).
  const [focusedDay, setFocusedDay] = React.useState<Date>(() =>
    startOfDay(value ?? new Date())
  )
  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const gridRef = React.useRef<HTMLDivElement>(null)
  const panelId = React.useId()
  const shouldFocusGrid = React.useRef(false)

  const minDay = min ? startOfDay(min) : undefined
  const maxDay = max ? startOfDay(max) : undefined

  const isDayDisabled = (day: Date) =>
    (minDay !== undefined && day.getTime() < minDay.getTime()) ||
    (maxDay !== undefined && day.getTime() > maxDay.getTime())

  const openPanel = () => {
    const anchor = startOfDay(value ?? new Date())
    setViewMonth(startOfMonth(anchor))
    setFocusedDay(anchor)
    shouldFocusGrid.current = true
    setOpen(true)
  }

  const closePanel = (restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  // Close on outside click or Escape while the panel is open.
  React.useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        closePanel(true)
      }
    }

    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  // Move DOM focus to the focused day after keyboard navigation or opening.
  React.useEffect(() => {
    if (!open || !shouldFocusGrid.current) return
    shouldFocusGrid.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>(
        `[data-day="${toDayKey(focusedDay)}"]`
      )
      ?.focus()
  }, [open, focusedDay])

  const selectDay = (day: Date) => {
    if (isDayDisabled(day)) return
    onChange?.(startOfDay(day))
    closePanel(true)
  }

  const moveFocus = (next: Date) => {
    const target = startOfDay(next)
    if (isDayDisabled(target)) return
    setFocusedDay(target)
    if (
      target.getMonth() !== viewMonth.getMonth() ||
      target.getFullYear() !== viewMonth.getFullYear()
    ) {
      setViewMonth(startOfMonth(target))
    }
    shouldFocusGrid.current = true
  }

  const shiftMonth = (delta: number) => {
    setViewMonth(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1)
    )
  }

  const handleGridKeyDown = (event: React.KeyboardEvent) => {
    const d = focusedDay
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    }
    if (event.key in offsets) {
      event.preventDefault()
      moveFocus(
        new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsets[event.key])
      )
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault()
      const delta = event.key === "PageUp" ? -1 : 1
      moveFocus(new Date(d.getFullYear(), d.getMonth() + delta, d.getDate()))
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault()
      const offset = event.key === "Home" ? -d.getDay() : 6 - d.getDay()
      moveFocus(new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset))
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      selectDay(focusedDay)
    } else if (event.key === "Tab") {
      closePanel(false)
    }
  }

  const today = startOfDay(new Date())
  const days = getCalendarDays(viewMonth)
  const weekdays = getWeekdayLabels()
  const monthLabel = viewMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })
  const displayValue = value
    ? value.toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-invalid={ariaInvalid}
        data-slot="date-picker-trigger"
        onClick={() => (open ? closePanel(true) : openPanel())}
        className={cn(
          "w-full justify-start text-left font-normal",
          !displayValue && "text-muted-foreground"
        )}
      >
        <Calendar className="opacity-60" />
        {displayValue ?? placeholder}
      </Button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-label="Choose date"
          data-slot="date-picker-content"
          className="bg-popover text-popover-foreground absolute left-0 top-full z-50 mt-1 w-72 rounded-md border p-3 shadow-md"
        >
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
            <div
              className="text-sm font-medium"
              aria-live="polite"
              data-slot="date-picker-month"
            >
              {monthLabel}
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

          <div className="text-muted-foreground mb-1 grid grid-cols-7 text-center text-xs">
            {weekdays.map((label) => (
              <div key={label} className="py-1" aria-hidden="true">
                {label}
              </div>
            ))}
          </div>

          <div
            ref={gridRef}
            role="grid"
            aria-label={monthLabel}
            className="grid grid-cols-7 gap-y-1 text-center"
            onKeyDown={handleGridKeyDown}
          >
            {days.map((day) => {
              const inMonth = day.getMonth() === viewMonth.getMonth()
              const selected = value !== undefined && isSameDay(day, value)
              const isToday = isSameDay(day, today)
              const isFocusTarget = isSameDay(day, focusedDay)
              const dayDisabled = isDayDisabled(day)
              return (
                <button
                  key={toDayKey(day)}
                  type="button"
                  role="gridcell"
                  data-day={toDayKey(day)}
                  aria-label={day.toLocaleDateString(undefined, {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                  aria-selected={selected}
                  aria-current={isToday ? "date" : undefined}
                  disabled={dayDisabled}
                  tabIndex={isFocusTarget ? 0 : -1}
                  onClick={() => selectDay(day)}
                  onFocus={() => setFocusedDay(startOfDay(day))}
                  className={cn(
                    "mx-auto flex size-8 items-center justify-center rounded-md text-sm transition-colors outline-none",
                    "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                    "hover:bg-accent hover:text-accent-foreground",
                    "disabled:pointer-events-none disabled:opacity-40",
                    !inMonth && "text-muted-foreground opacity-60",
                    isToday && !selected && "border-border border font-semibold",
                    selected &&
                      "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
                  )}
                >
                  {day.getDate()}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex justify-between border-t pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isDayDisabled(today)}
              onClick={() => selectDay(today)}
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
                  closePanel(true)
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

export { DatePicker, startOfDay, isSameDay, getCalendarDays }
