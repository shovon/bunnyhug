import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
const GRID_SIZE = 42 // 6 weeks, so the grid height never jumps between months

// All helpers work in local time and never mutate their inputs.

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1)
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Formats a date as `YYYY-MM-DD` (local time), suitable for API payloads and hidden inputs. */
export function toISODateString(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** Returns the 42 dates shown in the calendar grid for the month containing `month`. */
export function getCalendarDays(month: Date): Date[] {
  const firstOfMonth = startOfMonth(month)
  const gridStart = addDays(firstOfMonth, -firstOfMonth.getDay())
  return Array.from({ length: GRID_SIZE }, (_, i) => addDays(gridStart, i))
}

export function isDateDisabled(date: Date, min?: Date, max?: Date): boolean {
  const day = startOfDay(date).getTime()
  if (min && day < startOfDay(min).getTime()) return true
  if (max && day > startOfDay(max).getTime()) return true
  return false
}

export interface DatePickerProps {
  id?: string
  name?: string
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  min?: Date
  max?: Date
  disabled?: boolean
  "aria-invalid"?: boolean
  className?: string
}

function DatePicker({
  id,
  name,
  value,
  onChange,
  placeholder = "Pick a date",
  min,
  max,
  disabled = false,
  "aria-invalid": ariaInvalid,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [viewMonth, setViewMonth] = React.useState<Date>(() =>
    startOfMonth(value ?? new Date()),
  )
  const [focusedDay, setFocusedDay] = React.useState<Date>(() =>
    startOfDay(value ?? new Date()),
  )

  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const gridRef = React.useRef<HTMLDivElement>(null)
  // Set when the user navigates with the keyboard or opens the panel, so the
  // effect below knows to move DOM focus onto the focused day.
  const focusRequestedRef = React.useRef(false)
  const panelId = React.useId()

  const openPicker = () => {
    const base = value ?? new Date()
    setViewMonth(startOfMonth(base))
    setFocusedDay(startOfDay(base))
    focusRequestedRef.current = true
    setOpen(true)
  }

  const closePicker = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const selectDay = (day: Date) => {
    onChange?.(startOfDay(day))
    closePicker()
  }

  // Close on outside click and on Escape while the panel is open.
  React.useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closePicker()
      }
    }

    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  // Move focus onto the focused day after the panel renders or the cursor moves.
  React.useEffect(() => {
    if (!open || !focusRequestedRef.current) return
    focusRequestedRef.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>('button[data-focused="true"]')
      ?.focus()
  }, [open, focusedDay, viewMonth])

  const moveFocus = (next: Date) => {
    setFocusedDay(next)
    if (
      next.getMonth() !== viewMonth.getMonth() ||
      next.getFullYear() !== viewMonth.getFullYear()
    ) {
      setViewMonth(startOfMonth(next))
    }
    focusRequestedRef.current = true
  }

  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      PageUp: -30,
      PageDown: 30,
    }
    if (event.key in offsets) {
      event.preventDefault()
      moveFocus(addDays(focusedDay, offsets[event.key]))
    } else if (event.key === "Home") {
      event.preventDefault()
      moveFocus(addDays(focusedDay, -focusedDay.getDay()))
    } else if (event.key === "End") {
      event.preventDefault()
      moveFocus(addDays(focusedDay, 6 - focusedDay.getDay()))
    }
  }

  const days = getCalendarDays(viewMonth)
  const monthLabel = viewMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })

  return (
    <div ref={containerRef} className={cn("relative inline-block w-full", className)}>
      {name && (
        <input
          type="hidden"
          name={name}
          value={value ? toISODateString(value) : ""}
        />
      )}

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
        onClick={() => (open ? closePicker() : openPicker())}
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground",
        )}
      >
        <CalendarIcon />
        {value
          ? value.toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })
          : placeholder}
      </Button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Choose date"
          data-slot="date-picker-content"
          className="bg-popover text-popover-foreground absolute top-full left-0 z-50 mt-1 w-72 rounded-md border p-3 shadow-md"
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
              {monthLabel}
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

          <div className="text-muted-foreground mb-1 grid grid-cols-7 text-center text-xs">
            {WEEKDAY_LABELS.map((label) => (
              <div key={label} aria-hidden="true" className="py-1">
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
              const isSelected = value ? isSameDay(day, value) : false
              const isToday = isSameDay(day, new Date())
              const isOutsideMonth = day.getMonth() !== viewMonth.getMonth()
              const isDisabled = isDateDisabled(day, min, max)
              const isFocused = isSameDay(day, focusedDay)

              return (
                <button
                  key={toISODateString(day)}
                  type="button"
                  role="gridcell"
                  data-focused={isFocused ? "true" : "false"}
                  data-selected={isSelected ? "true" : undefined}
                  aria-selected={isSelected}
                  aria-label={day.toLocaleDateString(undefined, {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                  aria-current={isToday ? "date" : undefined}
                  disabled={isDisabled}
                  tabIndex={isFocused ? 0 : -1}
                  onClick={() => selectDay(day)}
                  onFocus={() => setFocusedDay(startOfDay(day))}
                  className={cn(
                    "mx-auto flex size-8 items-center justify-center rounded-md text-sm transition-colors outline-none",
                    "hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                    "disabled:pointer-events-none disabled:opacity-40",
                    isOutsideMonth && "text-muted-foreground",
                    isToday && !isSelected && "border-border border font-semibold",
                    isSelected &&
                      "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground",
                  )}
                >
                  {day.getDate()}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
