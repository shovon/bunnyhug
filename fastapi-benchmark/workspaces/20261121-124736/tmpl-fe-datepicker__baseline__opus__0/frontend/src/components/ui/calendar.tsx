import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import {
  addDays,
  addMonths,
  clampDate,
  compareDays,
  formatDate,
  getMonthGrid,
  getWeekdayLabels,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toISODate,
  type WeekStartsOn,
} from "@/lib/date"
import { cn } from "@/lib/utils"

type CalendarProps = Omit<React.ComponentProps<"div">, "onSelect"> & {
  /** Currently selected day. */
  selected?: Date
  /** Called when the user picks a day. */
  onSelect?: (date: Date) => void
  /** Month shown initially when nothing is selected. Defaults to today. */
  defaultMonth?: Date
  /** Earliest selectable day (inclusive). */
  minDate?: Date
  /** Latest selectable day (inclusive). */
  maxDate?: Date
  /** Return true to make a specific day unselectable. */
  isDateDisabled?: (date: Date) => boolean
  /** 0 = Sunday … 6 = Saturday. */
  weekStartsOn?: WeekStartsOn
  /** BCP 47 locale used for month / weekday names. Defaults to the browser's. */
  locale?: string
  /** Move focus to the active day on mount. */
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
  const gridRef = React.useRef<HTMLTableElement>(null)
  const shouldFocusRef = React.useRef(autoFocus)
  const headingId = React.useId()

  // The "focused" day drives both keyboard navigation (roving tabindex) and
  // which month is visible.
  const [focusedDate, setFocusedDate] = React.useState<Date>(() =>
    clampDate(startOfDay(selected ?? defaultMonth ?? today), minDate, maxDate),
  )

  // Keep the view in sync if the selected value changes from the outside.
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
        `[data-date="${toISODate(focusedDate)}"]`,
      )
      ?.focus()
  }, [focusedDate])

  const month = startOfMonth(focusedDate)
  const days = getMonthGrid(month, weekStartsOn)
  const weeks = Array.from({ length: 6 }, (_, i) => days.slice(i * 7, i * 7 + 7))
  const weekdayShort = getWeekdayLabels(locale, weekStartsOn, "short")
  const weekdayLong = getWeekdayLabels(locale, weekStartsOn, "long")

  const isDisabled = (date: Date) =>
    (minDate !== undefined && compareDays(date, minDate) < 0) ||
    (maxDate !== undefined && compareDays(date, maxDate) > 0) ||
    (isDateDisabled?.(date) ?? false)

  const canGoPrev =
    !minDate || compareDays(addDays(month, -1), startOfDay(minDate)) >= 0
  const canGoNext =
    !maxDate || compareDays(addMonths(month, 1), startOfDay(maxDate)) <= 0

  const moveFocus = (next: Date, focus = true) => {
    shouldFocusRef.current = focus
    setFocusedDate(clampDate(next, minDate, maxDate))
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

  const select = (date: Date) => {
    if (isDisabled(date)) return
    setFocusedDate(date)
    onSelect?.(date)
  }

  return (
    <div
      data-slot="calendar"
      className={cn("bg-background w-fit p-3", className)}
      {...props}
    >
      <div className="relative flex h-8 items-center justify-center">
        <button
          type="button"
          aria-label="Previous month"
          disabled={!canGoPrev}
          onClick={() => moveFocus(addMonths(focusedDate, -1), false)}
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "absolute left-0",
          )}
        >
          <ChevronLeftIcon />
        </button>
        <div
          id={headingId}
          aria-live="polite"
          className="text-sm font-medium select-none"
        >
          {formatDate(month, locale, { month: "long", year: "numeric" })}
        </div>
        <button
          type="button"
          aria-label="Next month"
          disabled={!canGoNext}
          onClick={() => moveFocus(addMonths(focusedDate, 1), false)}
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "absolute right-0",
          )}
        >
          <ChevronRightIcon />
        </button>
      </div>

      <table
        ref={gridRef}
        role="grid"
        aria-labelledby={headingId}
        onKeyDown={handleKeyDown}
        className="mt-3 border-collapse"
      >
        <thead>
          <tr>
            {weekdayShort.map((label, i) => (
              <th
                key={i}
                scope="col"
                abbr={weekdayLong[i]}
                className="text-muted-foreground size-9 p-0 text-[0.8rem] font-normal"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((day) => {
                const outside = !isSameMonth(day, month)
                const disabled = isDisabled(day)
                const isSelected = isSameDay(day, selected)
                const isToday = isSameDay(day, today)
                const isFocusTarget = isSameDay(day, focusedDate)
                return (
                  <td key={day.getTime()} className="p-0" role="gridcell">
                    <button
                      type="button"
                      data-date={toISODate(day)}
                      data-selected={isSelected || undefined}
                      data-today={isToday || undefined}
                      data-outside={outside || undefined}
                      tabIndex={isFocusTarget ? 0 : -1}
                      aria-selected={isSelected}
                      aria-disabled={disabled || undefined}
                      aria-current={isToday ? "date" : undefined}
                      aria-label={formatDate(day, locale, {
                        weekday: "long",
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                      onClick={() => select(day)}
                      onFocus={() => {
                        if (!isFocusTarget) setFocusedDate(day)
                      }}
                      className={cn(
                        buttonVariants({ variant: "ghost", size: "icon" }),
                        "font-normal aria-selected:opacity-100",
                        isToday && !isSelected && "bg-accent text-accent-foreground",
                        outside && "text-muted-foreground",
                        isSelected &&
                          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
                        disabled &&
                          "text-muted-foreground cursor-not-allowed opacity-50 hover:bg-transparent",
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
export type { CalendarProps }
