import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6

// ---------------------------------------------------------------------------
// Date helpers (local time, day precision)
// ---------------------------------------------------------------------------

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount)
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/** Adds months, clamping the day so e.g. Jan 31 + 1 month = Feb 28/29. */
function addMonths(date: Date, amount: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + amount, 1)
  const day = Math.min(
    date.getDate(),
    daysInMonth(target.getFullYear(), target.getMonth()),
  )
  return new Date(target.getFullYear(), target.getMonth(), day)
}

function isSameDay(a?: Date | null, b?: Date | null): boolean {
  if (!a || !b) return false
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

function compareDay(a: Date, b: Date): number {
  return startOfDay(a).getTime() - startOfDay(b).getTime()
}

function startOfWeek(date: Date, weekStartsOn: WeekDay): Date {
  const diff = (date.getDay() - weekStartsOn + 7) % 7
  return addDays(date, -diff)
}

function toDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** Parses a "YYYY-MM-DD" string into a local Date (no timezone shifting). */
function parseDateKey(value: string | null | undefined): Date | undefined {
  if (!value) return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return undefined
  const [, y, m, d] = match
  const date = new Date(Number(y), Number(m) - 1, Number(d))
  return date.getMonth() === Number(m) - 1 ? date : undefined
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

type CalendarProps = Omit<
  React.ComponentProps<"div">,
  "onSelect" | "defaultValue"
> & {
  /** Currently selected date. */
  selected?: Date
  /** Called when the user picks a day. */
  onSelect?: (date: Date) => void
  /** Month to display initially (defaults to selected date or today). */
  defaultMonth?: Date
  /** Earliest selectable day (inclusive). */
  minDate?: Date
  /** Latest selectable day (inclusive). */
  maxDate?: Date
  /** Custom predicate for disabling individual days. */
  isDateDisabled?: (date: Date) => boolean
  /** 0 = Sunday, 1 = Monday, ... */
  weekStartsOn?: WeekDay
  /** BCP 47 locale used for month/weekday labels. */
  locale?: string
  /** Move focus into the grid on mount. */
  autoFocus?: boolean
}

function Calendar({
  selected,
  onSelect,
  defaultMonth,
  minDate,
  maxDate,
  isDateDisabled,
  weekStartsOn = 0,
  locale,
  autoFocus = false,
  className,
  ...props
}: CalendarProps) {
  const today = React.useMemo(() => startOfDay(new Date()), [])
  const [month, setMonth] = React.useState(() =>
    startOfMonth(defaultMonth ?? selected ?? today),
  )
  const [focusedDate, setFocusedDate] = React.useState(() => {
    let initial = startOfDay(selected ?? defaultMonth ?? today)
    if (minDate && compareDay(initial, minDate) < 0) initial = startOfDay(minDate)
    if (maxDate && compareDay(initial, maxDate) > 0) initial = startOfDay(maxDate)
    return initial
  })
  const gridRef = React.useRef<HTMLTableElement>(null)
  const shouldFocusRef = React.useRef(autoFocus)

  const isDisabled = React.useCallback(
    (date: Date) =>
      (minDate !== undefined && compareDay(date, minDate) < 0) ||
      (maxDate !== undefined && compareDay(date, maxDate) > 0) ||
      (isDateDisabled?.(date) ?? false),
    [minDate, maxDate, isDateDisabled],
  )

  // Keep focus on the roving-tabindex day after keyboard navigation.
  React.useEffect(() => {
    if (!shouldFocusRef.current) return
    shouldFocusRef.current = false
    const button = gridRef.current?.querySelector<HTMLButtonElement>(
      `[data-date="${toDateKey(focusedDate)}"]`,
    )
    button?.focus()
  }, [focusedDate])

  const monthLabel = React.useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
      }).format(month),
    [locale, month],
  )

  const weekdays = React.useMemo(() => {
    const shortFmt = new Intl.DateTimeFormat(locale, { weekday: "short" })
    const longFmt = new Intl.DateTimeFormat(locale, { weekday: "long" })
    const start = startOfWeek(today, weekStartsOn)
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, i)
      return { short: shortFmt.format(day), long: longFmt.format(day) }
    })
  }, [locale, today, weekStartsOn])

  const dayLabelFmt = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: "full" }),
    [locale],
  )

  const weeks = React.useMemo(() => {
    const gridStart = startOfWeek(month, weekStartsOn)
    return Array.from({ length: 6 }, (_, w) =>
      Array.from({ length: 7 }, (_, d) => addDays(gridStart, w * 7 + d)),
    )
  }, [month, weekStartsOn])

  const prevMonthDisabled =
    minDate !== undefined &&
    compareDay(addDays(month, -1), startOfDay(minDate)) < 0
  const nextMonthDisabled =
    maxDate !== undefined &&
    compareDay(addMonths(month, 1), startOfDay(maxDate)) > 0

  const moveFocus = (date: Date) => {
    shouldFocusRef.current = true
    setFocusedDate(date)
    if (!isSameMonth(date, month)) setMonth(startOfMonth(date))
  }

  const goToMonth = (amount: number) => {
    const nextMonth = addMonths(month, amount)
    setMonth(startOfMonth(nextMonth))
    setFocusedDate(addMonths(focusedDate, amount))
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTableElement>) => {
    let next: Date | undefined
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
      case "Home":
        next = startOfWeek(focusedDate, weekStartsOn)
        break
      case "End":
        next = addDays(startOfWeek(focusedDate, weekStartsOn), 6)
        break
      case "PageUp":
        next = addMonths(focusedDate, event.shiftKey ? -12 : -1)
        break
      case "PageDown":
        next = addMonths(focusedDate, event.shiftKey ? 12 : 1)
        break
      default:
        return
    }
    event.preventDefault()
    if (minDate && compareDay(next, minDate) < 0) next = startOfDay(minDate)
    if (maxDate && compareDay(next, maxDate) > 0) next = startOfDay(maxDate)
    moveFocus(next)
  }

  const navButtonClass = cn(
    buttonVariants({ variant: "outline", size: "icon-sm" }),
    "size-7 p-0",
  )

  return (
    <div
      data-slot="calendar"
      className={cn("w-fit p-3 select-none", className)}
      {...props}
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          className={navButtonClass}
          onClick={() => goToMonth(-1)}
          disabled={prevMonthDisabled}
          aria-label="Previous month"
        >
          <ChevronLeftIcon />
        </button>
        <div className="text-sm font-medium" aria-live="polite" role="status">
          {monthLabel}
        </div>
        <button
          type="button"
          className={navButtonClass}
          onClick={() => goToMonth(1)}
          disabled={nextMonthDisabled}
          aria-label="Next month"
        >
          <ChevronRightIcon />
        </button>
      </div>
      <table
        ref={gridRef}
        role="grid"
        aria-label={monthLabel}
        className="border-collapse"
        onKeyDown={handleKeyDown}
      >
        <thead>
          <tr>
            {weekdays.map((day) => (
              <th
                key={day.long}
                scope="col"
                abbr={day.long}
                className="text-muted-foreground size-9 text-[0.8rem] font-normal"
              >
                {day.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={toDateKey(week[0])}>
              {week.map((day) => {
                const outside = !isSameMonth(day, month)
                const isSelected = isSameDay(day, selected)
                const isToday = isSameDay(day, today)
                const disabled = isDisabled(day)
                const isFocusTarget = isSameDay(day, focusedDate)
                return (
                  <td
                    key={toDateKey(day)}
                    className="p-0 text-center"
                    aria-selected={isSelected || undefined}
                  >
                    <button
                      type="button"
                      data-date={toDateKey(day)}
                      data-selected={isSelected || undefined}
                      data-today={isToday || undefined}
                      data-outside={outside || undefined}
                      tabIndex={isFocusTarget ? 0 : -1}
                      disabled={disabled}
                      aria-label={dayLabelFmt.format(day)}
                      aria-current={isToday ? "date" : undefined}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setFocusedDate(day)
                        if (outside) setMonth(startOfMonth(day))
                        onSelect?.(day)
                      }}
                      className={cn(
                        buttonVariants({ variant: "ghost", size: "icon" }),
                        "font-normal",
                        isToday && !isSelected && "bg-accent text-accent-foreground",
                        outside && "text-muted-foreground opacity-60",
                        isSelected &&
                          "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground opacity-100",
                      )}
                    >
                      {day.getDate()}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export type { CalendarProps, WeekDay }
export {
  addDays,
  addMonths,
  Calendar,
  isSameDay,
  parseDateKey,
  startOfDay,
  toDateKey,
}
