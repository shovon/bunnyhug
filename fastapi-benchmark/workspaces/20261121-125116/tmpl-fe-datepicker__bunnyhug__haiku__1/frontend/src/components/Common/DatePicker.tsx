import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  formatDate,
  formatLongDate,
  formatMonthYear,
  getMonthGrid,
  getWeekdayLabels,
  isDateDisabled,
  isSameDay,
  moveFocusDate,
  startOfDay,
  toISODate,
  type Weekday,
} from "@/lib/calendar"
import { cn } from "@/lib/utils"

export type DatePickerProps = {
  /** Selected date. `undefined` means nothing is selected. */
  value?: Date
  onChange: (date: Date) => void
  min?: Date
  max?: Date
  placeholder?: string
  disabled?: boolean
  id?: string
  /** BCP 47 locale tag, e.g. "en-GB". Defaults to the browser locale. */
  locale?: string
  weekStartsOn?: Weekday
  className?: string
  "aria-invalid"?: boolean
}

/**
 * Controlled date picker. Compatible with react-hook-form via
 * `<Controller render={({ field }) => <DatePicker {...field} />} />`
 * as long as the field's onChange is called with a Date.
 *
 * Keyboard: Enter/Space select, arrows move by day/week, PageUp/PageDown
 * move by month, Escape closes and returns focus to the trigger.
 */
function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  id,
  locale,
  weekStartsOn = 0,
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const generatedId = React.useId()
  const baseId = id ?? generatedId
  const panelId = `${baseId}-panel`

  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const gridRef = React.useRef<HTMLDivElement>(null)

  const [open, setOpen] = React.useState(false)
  // The "cursor" date. It determines which month is shown and which day is
  // reachable by Tab. It is always inside the displayed grid.
  const [focusDate, setFocusDate] = React.useState<Date>(() =>
    startOfDay(new Date())
  )

  const today = startOfDay(new Date())

  const openPanel = () => {
    setFocusDate(startOfDay(value ?? new Date()))
    setOpen(true)
  }

  const closePanel = () => setOpen(false)

  const closeAndRestoreFocus = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const selectDate = (date: Date) => {
    if (isDateDisabled(date, { min, max })) return
    onChange(startOfDay(date))
    closeAndRestoreFocus()
  }

  // Close on pointer down outside the component.
  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) closePanel()
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [open])

  // Move DOM focus to the cursor day whenever it changes while open.
  React.useEffect(() => {
    if (!open) return
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-iso="${toISODate(focusDate)}"]`)
      ?.focus()
  }, [open, focusDate])

  const handleContainerKeyDown = (event: React.KeyboardEvent) => {
    if (open && event.key === "Escape") {
      event.stopPropagation()
      closeAndRestoreFocus()
    }
  }

  const handleGridKeyDown = (event: React.KeyboardEvent) => {
    const next = moveFocusDate(focusDate, event.key)
    if (!next) return
    event.preventDefault()
    setFocusDate(next)
  }

  const grid = getMonthGrid(
    focusDate.getFullYear(),
    focusDate.getMonth(),
    weekStartsOn
  )
  const weekdayLabels = getWeekdayLabels(weekStartsOn, locale)
  const monthLabel = formatMonthYear(focusDate, locale)

  return (
    <div
      ref={containerRef}
      className={cn("relative inline-block", className)}
      onKeyDown={handleContainerKeyDown}
    >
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
        onClick={() => (open ? closePanel() : openPanel())}
        className={cn(
          "w-[240px] justify-start text-left font-normal",
          !value && "text-muted-foreground"
        )}
      >
        <CalendarIcon />
        {value ? formatDate(value, locale) : placeholder}
      </Button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Choose a date"
          className="bg-popover text-popover-foreground absolute top-full left-0 z-50 mt-1 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="flex items-center justify-between pb-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => setFocusDate((d) => addMonths(d, -1))}
            >
              <ChevronLeftIcon />
            </Button>
            <span className="text-sm font-medium" aria-live="polite">
              {monthLabel}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => setFocusDate((d) => addMonths(d, 1))}
            >
              <ChevronRightIcon />
            </Button>
          </div>

          <div
            ref={gridRef}
            role="grid"
            aria-label={monthLabel}
            onKeyDown={handleGridKeyDown}
          >
            <div role="row" className="grid grid-cols-7 pb-1">
              {weekdayLabels.map((label, i) => (
                <div
                  key={i}
                  role="columnheader"
                  className="text-muted-foreground text-center text-xs font-normal"
                >
                  {label}
                </div>
              ))}
            </div>

            {grid.map((row, rowIndex) => (
              <div key={rowIndex} role="row" className="grid grid-cols-7">
                {row.map(({ date, inMonth }) => {
                  const iso = toISODate(date)
                  const selected = value !== undefined && isSameDay(date, value)
                  const isToday = isSameDay(date, today)
                  const disabledDay = isDateDisabled(date, { min, max })

                  return (
                    <div key={iso} role="gridcell" className="flex justify-center">
                      <button
                        type="button"
                        data-iso={iso}
                        tabIndex={isSameDay(date, focusDate) ? 0 : -1}
                        aria-label={formatLongDate(date, locale)}
                        aria-pressed={selected}
                        aria-disabled={disabledDay || undefined}
                        aria-current={isToday ? "date" : undefined}
                        onFocus={() =>
                          setFocusDate((prev) =>
                            isSameDay(prev, date) ? prev : date
                          )
                        }
                        onClick={() => selectDate(date)}
                        className={cn(
                          "size-8 rounded-md text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          inMonth ? "" : "text-muted-foreground",
                          selected
                            ? "bg-primary text-primary-foreground hover:bg-primary/90"
                            : "hover:bg-accent hover:text-accent-foreground",
                          isToday && !selected && "font-semibold",
                          disabledDay &&
                            "text-muted-foreground cursor-not-allowed opacity-40 line-through"
                        )}
                      >
                        {date.getDate()}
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
