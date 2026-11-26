import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  addDays,
  addMonths,
  formatISODate,
  getCalendarDays,
  isDateDisabled,
  isSameDay,
  startOfDay,
  startOfMonth,
} from "@/lib/date"
import { cn } from "@/lib/utils"

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

type DatePickerProps = {
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  min?: Date
  max?: Date
  id?: string
  name?: string
  "aria-invalid"?: boolean
  className?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  min,
  max,
  id,
  name,
  "aria-invalid": ariaInvalid,
  className,
}: DatePickerProps) {
  const generatedId = React.useId()
  const triggerId = id ?? generatedId
  const panelId = `${triggerId}-panel`

  const [open, setOpen] = React.useState(false)
  // The focused day drives the visible month, so keyboard focus is never
  // stranded on a day outside the displayed grid.
  const [focusDate, setFocusDate] = React.useState<Date>(() =>
    startOfDay(value ?? new Date())
  )
  const focusRequested = React.useRef(false)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)

  const viewMonth = startOfMonth(focusDate)
  const today = startOfDay(new Date())

  function openPanel() {
    focusRequested.current = true
    setFocusDate(startOfDay(value ?? new Date()))
    setOpen(true)
  }

  function closePanel({ restoreFocus }: { restoreFocus: boolean }) {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  // Close on outside click or Escape while open.
  React.useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  // Move DOM focus to the focused day after keyboard navigation or opening.
  React.useEffect(() => {
    if (!open || !focusRequested.current) return
    focusRequested.current = false
    panelRef.current
      ?.querySelector<HTMLButtonElement>('button[data-focused="true"]')
      ?.focus()
  }, [open, focusDate])

  function selectDate(date: Date) {
    if (isDateDisabled(date, min, max)) return
    onChange?.(startOfDay(date))
    closePanel({ restoreFocus: true })
  }

  function moveFocus(date: Date) {
    focusRequested.current = true
    setFocusDate(date)
  }

  function handleGridKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    let next: Date
    switch (event.key) {
      case "ArrowLeft":
        next = addDays(focusDate, -1)
        break
      case "ArrowRight":
        next = addDays(focusDate, 1)
        break
      case "ArrowUp":
        next = addDays(focusDate, -7)
        break
      case "ArrowDown":
        next = addDays(focusDate, 7)
        break
      case "PageUp":
        next = addMonths(focusDate, -1)
        break
      case "PageDown":
        next = addMonths(focusDate, 1)
        break
      default:
        return
    }
    event.preventDefault()
    moveFocus(next)
  }

  const monthLabel = viewMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })
  const days = getCalendarDays(viewMonth)

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <Button
        ref={triggerRef}
        id={triggerId}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-invalid={ariaInvalid}
        data-slot="date-picker-trigger"
        onClick={() => (open ? closePanel({ restoreFocus: true }) : openPanel())}
        className={cn(
          "w-full justify-start text-left font-normal",
          !value && "text-muted-foreground"
        )}
      >
        <CalendarIcon className="size-4 opacity-50" />
        {value
          ? value.toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })
          : placeholder}
      </Button>

      {name && (
        <input
          type="hidden"
          name={name}
          value={value ? formatISODate(value) : ""}
        />
      )}

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="Choose date"
          data-slot="date-picker-content"
          className="bg-popover text-popover-foreground absolute top-full left-0 z-50 mt-2 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="flex items-center justify-between pb-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Previous month"
              onClick={() => setFocusDate(addMonths(focusDate, -1))}
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {monthLabel}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Next month"
              onClick={() => setFocusDate(addMonths(focusDate, 1))}
            >
              <ChevronRightIcon className="size-4" />
            </Button>
          </div>

          <div role="grid" aria-label={monthLabel} onKeyDown={handleGridKeyDown}>
            <div role="row" className="grid grid-cols-7">
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  role="columnheader"
                  className="text-muted-foreground flex h-8 items-center justify-center text-xs font-normal"
                >
                  {label}
                </div>
              ))}
            </div>

            {Array.from({ length: 6 }, (_, weekIndex) => (
              <div key={weekIndex} role="row" className="grid grid-cols-7">
                {days.slice(weekIndex * 7, weekIndex * 7 + 7).map((day) => {
                  const selected = value ? isSameDay(day, value) : false
                  const isFocused = isSameDay(day, focusDate)
                  const outsideMonth = day.getMonth() !== viewMonth.getMonth()
                  const isToday = isSameDay(day, today)
                  const dayDisabled = isDateDisabled(day, min, max)

                  return (
                    <div key={day.getTime()} role="gridcell" className="flex justify-center">
                      <button
                        type="button"
                        tabIndex={isFocused ? 0 : -1}
                        data-focused={isFocused}
                        aria-selected={selected}
                        aria-current={isToday ? "date" : undefined}
                        aria-label={day.toLocaleDateString(undefined, {
                          weekday: "long",
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })}
                        disabled={dayDisabled}
                        onClick={() => selectDate(day)}
                        className={cn(
                          "inline-flex size-8 items-center justify-center rounded-md text-sm font-normal outline-none transition-colors",
                          "hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                          "disabled:pointer-events-none disabled:opacity-40",
                          outsideMonth && "text-muted-foreground opacity-60",
                          isToday && !selected && "border-border border",
                          selected &&
                            "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground"
                        )}
                      >
                        {day.getDate()}
                      </button>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
export type { DatePickerProps }
