import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  addDays,
  addMonths,
  formatDisplayDate,
  formatISODate,
  formatLongDate,
  formatMonthYear,
  getCalendarGrid,
  getWeekdayLabels,
  isDateInRange,
  isSameDay,
  startOfDay,
  type Weekday,
} from "@/lib/date"
import { cn } from "@/lib/utils"

export interface DatePickerProps {
  id?: string
  name?: string
  /** Selected date. Controlled: `undefined` means no date is selected. */
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  /** Earliest selectable day (inclusive). Time of day is ignored. */
  min?: Date
  /** Latest selectable day (inclusive). Time of day is ignored. */
  max?: Date
  weekStartsOn?: Weekday
  /** BCP 47 locale tag, e.g. "en-US". Defaults to the browser locale. */
  locale?: string
  className?: string
  "aria-invalid"?: boolean
}

/**
 * Button-triggered date picker with a month grid popover.
 * Controlled via `value` / `onChange`. Keyboard: Arrow keys move the focused
 * day, PageUp/PageDown change month, Enter/Space select, Escape closes.
 */
function DatePicker({
  id,
  name,
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  min,
  max,
  weekStartsOn = 0,
  locale,
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  // The day that has keyboard focus. Also determines which month is shown.
  const [cursor, setCursor] = React.useState<Date>(() =>
    startOfDay(value ?? new Date())
  )
  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const gridRef = React.useRef<HTMLDivElement>(null)
  // Set when focus should move into the grid on the next render.
  const pendingFocusRef = React.useRef(false)

  const today = startOfDay(new Date())
  const weekdayLabels = React.useMemo(
    () => getWeekdayLabels(weekStartsOn, locale),
    [weekStartsOn, locale]
  )
  const days = React.useMemo(
    () => getCalendarGrid(cursor.getFullYear(), cursor.getMonth(), weekStartsOn),
    [cursor, weekStartsOn]
  )

  const close = React.useCallback((restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const openPanel = () => {
    setCursor(startOfDay(value ?? new Date()))
    pendingFocusRef.current = true
    setOpen(true)
  }

  // Close on outside pointer-down and on Escape while open.
  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open, close])

  // Move DOM focus to the cursor day when keyboard navigation asked for it.
  React.useEffect(() => {
    if (!open || !pendingFocusRef.current) return
    pendingFocusRef.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>('[data-cursor="true"]')
      ?.focus()
  }, [open, cursor])

  const select = (day: Date) => {
    if (!isDateInRange(day, min, max)) return
    onChange?.(startOfDay(day))
    close(true)
  }

  const moveCursor = (next: Date) => {
    pendingFocusRef.current = true
    setCursor(next)
  }

  const onDayKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    switch (event.key) {
      case "ArrowLeft":
        moveCursor(addDays(cursor, -1))
        break
      case "ArrowRight":
        moveCursor(addDays(cursor, 1))
        break
      case "ArrowUp":
        moveCursor(addDays(cursor, -7))
        break
      case "ArrowDown":
        moveCursor(addDays(cursor, 7))
        break
      case "PageUp":
        moveCursor(addMonths(cursor, -1))
        break
      case "PageDown":
        moveCursor(addMonths(cursor, 1))
        break
      default:
        return
    }
    event.preventDefault()
  }

  const displayValue = value ? formatDisplayDate(value, locale) : undefined

  return (
    <div ref={rootRef} className="relative inline-block">
      {name && (
        <input
          type="hidden"
          name={name}
          value={value ? formatISODate(value) : ""}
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
        aria-invalid={ariaInvalid}
        onClick={() => (open ? close(true) : openPanel())}
        className={cn(
          "w-[240px] justify-start font-normal",
          !displayValue && "text-muted-foreground",
          className
        )}
      >
        <CalendarIcon />
        {displayValue ?? placeholder}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute left-0 top-full z-50 mt-1 w-max rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => setCursor(addMonths(cursor, -1))}
            >
              <ChevronLeftIcon />
            </Button>
            <div
              aria-live="polite"
              className="text-sm font-medium"
            >
              {formatMonthYear(cursor, locale)}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => setCursor(addMonths(cursor, 1))}
            >
              <ChevronRightIcon />
            </Button>
          </div>

          <div className="text-muted-foreground mb-1 grid grid-cols-7 gap-1 text-center text-xs">
            {weekdayLabels.map((label, i) => (
              <div key={`${label}-${i}`} aria-hidden="true" className="size-8 leading-8">
                {label}
              </div>
            ))}
          </div>

          <div ref={gridRef} role="grid" className="grid grid-cols-7 gap-1">
            {days.map((day) => {
              const selected = value !== undefined && isSameDay(day, value)
              const isCursor = isSameDay(day, cursor)
              const isToday = isSameDay(day, today)
              const outsideMonth = day.getMonth() !== cursor.getMonth()
              const enabled = isDateInRange(day, min, max)
              return (
                <button
                  key={formatISODate(day)}
                  type="button"
                  role="gridcell"
                  data-date={formatISODate(day)}
                  data-cursor={isCursor ? "true" : undefined}
                  tabIndex={isCursor ? 0 : -1}
                  aria-label={formatLongDate(day, locale)}
                  aria-selected={selected}
                  aria-disabled={!enabled}
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => select(day)}
                  onKeyDown={onDayKeyDown}
                  className={cn(
                    "inline-flex size-8 items-center justify-center rounded-md text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    outsideMonth && "text-muted-foreground",
                    selected
                      ? "bg-primary text-primary-foreground hover:bg-primary/90"
                      : "hover:bg-accent hover:text-accent-foreground",
                    isToday && !selected && "border-input border font-semibold",
                    !enabled &&
                      "text-muted-foreground cursor-not-allowed opacity-50 hover:bg-transparent"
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
