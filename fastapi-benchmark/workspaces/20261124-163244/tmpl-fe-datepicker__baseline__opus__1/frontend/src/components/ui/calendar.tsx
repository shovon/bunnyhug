import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import {
  addDays,
  addMonths,
  clampDate,
  compareDays,
  getCalendarWeeks,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toISODate,
  type WeekStart,
} from "@/lib/date"
import { cn } from "@/lib/utils"

export interface CalendarProps
  extends Omit<React.ComponentProps<"div">, "onSelect"> {
  /** Currently selected date. */
  selected?: Date
  /** Called when the user picks a (non-disabled) day. */
  onSelect?: (date: Date) => void
  /** Earliest selectable date (inclusive). */
  minDate?: Date
  /** Latest selectable date (inclusive). */
  maxDate?: Date
  /** Extra predicate for disabling specific days. */
  isDateDisabled?: (date: Date) => boolean
  /** 0 = Sunday, 1 = Monday, … Defaults to 0. */
  weekStartsOn?: WeekStart
  /** BCP 47 locale for month/weekday labels. Defaults to the browser locale. */
  locale?: string
  /** Move focus to the active day on mount. */
  autoFocus?: boolean
}

function Calendar({
  selected,
  onSelect,
  minDate,
  maxDate,
  isDateDisabled,
  weekStartsOn = 0,
  locale,
  autoFocus = false,
  className,
  ...props
}: CalendarProps) {
  const today = startOfDay(new Date())
  const [focusedDate, setFocusedDate] = React.useState<Date>(() =>
    clampDate(selected ? startOfDay(selected) : today, minDate, maxDate),
  )
  const gridRef = React.useRef<HTMLTableElement>(null)
  const shouldFocusRef = React.useRef(autoFocus)

  // Keep the visible month in sync when the selection changes from outside.
  const selectedTime = selected?.getTime()
  React.useEffect(() => {
    if (selectedTime !== undefined) {
      setFocusedDate(startOfDay(new Date(selectedTime)))
    }
  }, [selectedTime])

  React.useEffect(() => {
    if (!shouldFocusRef.current) return
    shouldFocusRef.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>(
        `button[data-day="${toISODate(focusedDate)}"]`,
      )
      ?.focus()
  }, [focusedDate])

  const month = startOfMonth(focusedDate)
  const monthTime = month.getTime()
  const weeks = React.useMemo(
    () => getCalendarWeeks(new Date(monthTime), weekStartsOn),
    [monthTime, weekStartsOn],
  )

  const formatters = React.useMemo(
    () => ({
      monthYear: new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
      }),
      weekdayShort: new Intl.DateTimeFormat(locale, { weekday: "short" }),
      weekdayLong: new Intl.DateTimeFormat(locale, { weekday: "long" }),
      full: new Intl.DateTimeFormat(locale, { dateStyle: "full" }),
    }),
    [locale],
  )

  const isDisabled = React.useCallback(
    (date: Date) =>
      (minDate !== undefined && compareDays(date, minDate) < 0) ||
      (maxDate !== undefined && compareDays(date, maxDate) > 0) ||
      (isDateDisabled?.(date) ?? false),
    [minDate, maxDate, isDateDisabled],
  )

  const canGoPrev =
    !minDate || compareDays(addDays(month, -1), startOfDay(minDate)) >= 0
  const nextMonthStart = startOfMonth(addMonths(month, 1))
  const canGoNext = !maxDate || compareDays(nextMonthStart, maxDate) <= 0

  const moveFocus = (date: Date, focus = true) => {
    shouldFocusRef.current = focus
    setFocusedDate(clampDate(date, minDate, maxDate))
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
    moveFocus(next)
  }

  const selectDay = (date: Date) => {
    if (isDisabled(date)) return
    moveFocus(date)
    onSelect?.(date)
  }

  const weekdays = weeks[0]

  return (
    <div
      data-slot="calendar"
      className={cn("w-fit p-3", className)}
      {...props}
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "size-7",
          )}
          onClick={() => moveFocus(addMonths(focusedDate, -1), false)}
          disabled={!canGoPrev}
          aria-label="Previous month"
        >
          <ChevronLeftIcon />
        </button>
        <div className="text-sm font-medium" aria-live="polite">
          {formatters.monthYear.format(month)}
        </div>
        <button
          type="button"
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "size-7",
          )}
          onClick={() => moveFocus(addMonths(focusedDate, 1), false)}
          disabled={!canGoNext}
          aria-label="Next month"
        >
          <ChevronRightIcon />
        </button>
      </div>
      <table
        ref={gridRef}
        role="grid"
        aria-label={formatters.monthYear.format(month)}
        className="border-collapse"
        onKeyDown={handleKeyDown}
      >
        <thead>
          <tr>
            {weekdays.map((day) => (
              <th
                key={day.getDay()}
                scope="col"
                abbr={formatters.weekdayLong.format(day)}
                className="text-muted-foreground size-8 text-[0.8rem] font-normal"
              >
                {formatters.weekdayShort.format(day).slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={toISODate(week[0])}>
              {week.map((day) => {
                const iso = toISODate(day)
                const isSelected = isSameDay(day, selected)
                const isToday = isSameDay(day, today)
                const isOutside = !isSameMonth(day, month)
                const disabled = isDisabled(day)
                const isFocusTarget = isSameDay(day, focusedDate)
                return (
                  <td
                    key={iso}
                    role="gridcell"
                    aria-selected={isSelected || undefined}
                    className="p-0 text-center"
                  >
                    <button
                      type="button"
                      data-day={iso}
                      data-selected={isSelected || undefined}
                      data-today={isToday || undefined}
                      data-outside={isOutside || undefined}
                      tabIndex={isFocusTarget ? 0 : -1}
                      aria-label={formatters.full.format(day)}
                      aria-current={isToday ? "date" : undefined}
                      aria-disabled={disabled || undefined}
                      onClick={() => selectDay(day)}
                      onFocus={() => {
                        if (!isFocusTarget) setFocusedDate(day)
                      }}
                      className={cn(
                        buttonVariants({ variant: "ghost", size: "icon-sm" }),
                        "font-normal",
                        isToday && !isSelected && "bg-accent text-accent-foreground",
                        isOutside && "text-muted-foreground opacity-60",
                        isSelected &&
                          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
                        disabled &&
                          "text-muted-foreground cursor-not-allowed opacity-40 hover:bg-transparent",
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

export { Calendar }
