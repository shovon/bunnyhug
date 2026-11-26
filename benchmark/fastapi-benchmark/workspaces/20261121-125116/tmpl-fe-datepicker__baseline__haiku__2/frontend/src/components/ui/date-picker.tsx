import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  formatDisplayDate,
  getMonthGrid,
  isDateDisabled,
  isSameDay,
  shiftMonth,
  startOfDay,
  toISODate,
} from "@/lib/date"
import { cn } from "@/lib/utils"

export type DatePickerProps = {
  id?: string
  /** When provided, a hidden input with the ISO date (YYYY-MM-DD) is rendered for forms. */
  name?: string
  value?: Date
  onChange?: (date: Date | undefined) => void
  /** Earliest selectable day (inclusive). */
  min?: Date
  /** Latest selectable day (inclusive). */
  max?: Date
  placeholder?: string
  disabled?: boolean
  /** Show a "Clear" action when a date is selected. Defaults to true. */
  clearable?: boolean
  /** 0 = Sunday, 1 = Monday, ... Defaults to 0. */
  weekStartsOn?: number
  /** BCP 47 locale for labels. Defaults to the browser locale. */
  locale?: string
  className?: string
  "aria-invalid"?: boolean
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function DatePicker({
  id,
  name,
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  clearable = true,
  weekStartsOn = 0,
  locale,
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [viewMonth, setViewMonth] = React.useState<Date>(() =>
    shiftMonth(value ?? new Date(), 0)
  )
  // The day that holds the roving tab stop inside the grid.
  const [focusedDate, setFocusedDate] = React.useState<Date>(() =>
    startOfDay(value ?? new Date())
  )

  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const gridRef = React.useRef<HTMLDivElement>(null)
  // Set when keyboard/open actions should move DOM focus to the focused day.
  const moveFocusRef = React.useRef(false)
  const dialogId = React.useId()

  const today = startOfDay(new Date())
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(viewMonth)

  const cells = React.useMemo(
    () =>
      getMonthGrid(viewMonth.getFullYear(), viewMonth.getMonth(), weekStartsOn),
    [viewMonth, weekStartsOn]
  )

  const weekdays = React.useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        // 2024-01-07 was a Sunday; offset from it to get each header in order.
        new Intl.DateTimeFormat(locale, { weekday: "short" }).format(
          new Date(2024, 0, 7 + ((i + weekStartsOn) % 7))
        )
      ),
    [locale, weekStartsOn]
  )

  const openPicker = () => {
    const base = value ?? new Date()
    setViewMonth(shiftMonth(base, 0))
    setFocusedDate(startOfDay(base))
    moveFocusRef.current = true
    setOpen(true)
  }

  const closePicker = (returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }

  const selectDate = (date: Date) => {
    if (isDateDisabled(date, min, max)) return
    onChange?.(date)
    closePicker(true)
  }

  const navigateMonth = (delta: number) => {
    const nextMonth = shiftMonth(viewMonth, delta)
    const daysInNextMonth = new Date(
      nextMonth.getFullYear(),
      nextMonth.getMonth() + 1,
      0
    ).getDate()
    setViewMonth(nextMonth)
    setFocusedDate(
      new Date(
        nextMonth.getFullYear(),
        nextMonth.getMonth(),
        Math.min(focusedDate.getDate(), daysInNextMonth)
      )
    )
  }

  // Close when clicking anywhere outside the component.
  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [open])

  // Move DOM focus to the roving-tabindex day after keyboard navigation or open.
  React.useEffect(() => {
    if (!open || !moveFocusRef.current) return
    moveFocusRef.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>("button[data-focus-target]")
      ?.focus()
  }, [open, focusedDate, viewMonth])

  const handleContainerKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.preventDefault()
      closePicker(true)
    }
  }

  const handleGridKeyDown = (event: React.KeyboardEvent) => {
    let next: Date
    switch (event.key) {
      case "ArrowLeft":
        next = addDays(focusedDate, -1)
        break
      case "ArrowRight":
        next = addDays(focusedDate, 1)
        break
      case "ArrowUp":
        next = addDays(focusedDate, -7)
        break
      case "ArrowDown":
        next = addDays(focusedDate, 7)
        break
      default:
        return
    }
    event.preventDefault()
    moveFocusRef.current = true
    setFocusedDate(next)
    setViewMonth(shiftMonth(next, 0))
  }

  const rows: Date[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7))
  }

  return (
    <div
      ref={containerRef}
      className={cn("relative w-full", className)}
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
        aria-controls={open ? dialogId : undefined}
        aria-invalid={ariaInvalid}
        onClick={() => (open ? closePicker(true) : openPicker())}
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground"
        )}
      >
        <CalendarIcon />
        {value ? formatDisplayDate(value, locale) : placeholder}
      </Button>

      {name && (
        <input
          type="hidden"
          name={name}
          value={value ? toISODate(value) : ""}
        />
      )}

      {open && (
        <div
          id={dialogId}
          role="dialog"
          aria-modal="false"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute top-full left-0 z-50 mt-2 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="flex items-center justify-between pb-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              className="size-8"
              onClick={() => navigateMonth(-1)}
            >
              <ChevronLeftIcon />
            </Button>
            <div aria-live="polite" className="text-sm font-medium">
              {monthLabel}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              className="size-8"
              onClick={() => navigateMonth(1)}
            >
              <ChevronRightIcon />
            </Button>
          </div>

          <div
            ref={gridRef}
            role="group"
            aria-label={monthLabel}
            onKeyDown={handleGridKeyDown}
          >
            <div className="grid grid-cols-7">
              {weekdays.map((weekday) => (
                <div
                  key={weekday}
                  className="text-muted-foreground flex h-8 w-9 items-center justify-center text-xs font-normal"
                >
                  {weekday}
                </div>
              ))}
            </div>

            {rows.map((row) => (
              <div key={row[0].getTime()} className="grid grid-cols-7">
                {row.map((date) => {
                  const selected = !!value && isSameDay(date, value)
                  const isToday = isSameDay(date, today)
                  const outsideMonth = date.getMonth() !== viewMonth.getMonth()
                  const isFocusTarget = isSameDay(date, focusedDate)
                  const dayDisabled = isDateDisabled(date, min, max)

                  return (
                    <button
                      key={date.getTime()}
                      type="button"
                      tabIndex={isFocusTarget ? 0 : -1}
                      data-focus-target={isFocusTarget ? "" : undefined}
                      aria-label={formatDisplayDate(date, locale)}
                      aria-pressed={selected}
                      aria-current={isToday ? "date" : undefined}
                      aria-disabled={dayDisabled || undefined}
                      onFocus={() => setFocusedDate(startOfDay(date))}
                      onClick={() => selectDate(date)}
                      className={cn(
                        "m-0.5 flex size-8 items-center justify-center rounded-md text-sm font-normal transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        outsideMonth && "text-muted-foreground opacity-50",
                        isToday && !selected && "border border-input font-semibold",
                        selected &&
                          "bg-primary text-primary-foreground font-semibold hover:bg-primary hover:text-primary-foreground",
                        dayDisabled &&
                          "cursor-not-allowed opacity-40 hover:bg-transparent hover:text-current"
                      )}
                    >
                      {date.getDate()}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            {clearable && value ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange?.(undefined)
                  closePicker(true)
                }}
              >
                Clear
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isDateDisabled(today, min, max)}
              onClick={() => selectDate(today)}
            >
              Today
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
