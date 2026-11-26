import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"

import {
  type CalendarDate,
  fromLocalDate,
  isSameDay,
  isSameMonth,
  monthGrid,
  type NavigationIntent,
  navigate,
  startOfMonth,
  toUtcDate,
  type Weekday,
} from "@/lib/calendar-date"
import { cn } from "@/lib/utils"
import { Button } from "./button"

const intentForKey = (
  e: Pick<React.KeyboardEvent, "key" | "shiftKey">,
): NavigationIntent | undefined => {
  switch (e.key) {
    case "ArrowLeft":
      return "previousDay"
    case "ArrowRight":
      return "nextDay"
    case "ArrowUp":
      return "previousWeek"
    case "ArrowDown":
      return "nextWeek"
    case "Home":
      return "startOfWeek"
    case "End":
      return "endOfWeek"
    case "PageUp":
      return e.shiftKey ? "previousYear" : "previousMonth"
    case "PageDown":
      return e.shiftKey ? "nextYear" : "nextMonth"
    default:
      return undefined
  }
}

const utcFormatter = (
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
) => new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })

type CalendarProps = {
  selected?: CalendarDate
  onSelect?: (date: CalendarDate) => void
  /** Defaults to the host's current local date. */
  today?: CalendarDate
  /** Month shown first when nothing is selected. Defaults to `today`. */
  defaultMonth?: CalendarDate
  isDateDisabled?: (date: CalendarDate) => boolean
  weekStartsOn?: Weekday
  locale?: string
  /** Focus the active day on mount (e.g. when opened in a popover). */
  autoFocus?: boolean
  className?: string
}

function Calendar({
  selected,
  onSelect,
  today: todayProp,
  defaultMonth,
  isDateDisabled = () => false,
  weekStartsOn = 0,
  locale,
  autoFocus = false,
  className,
}: CalendarProps) {
  const today = todayProp ?? fromLocalDate(new Date())
  const [focused, setFocused] = React.useState<CalendarDate>(
    () => selected ?? defaultMonth ?? today,
  )
  const shouldFocus = React.useRef(autoFocus)
  const gridRef = React.useRef<HTMLTableElement>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: focus follows the focused date
  React.useEffect(() => {
    if (!shouldFocus.current) return
    shouldFocus.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>('button[tabindex="0"]')
      ?.focus()
  }, [focused])

  const formats = React.useMemo(
    () => ({
      caption: utcFormatter(locale, { month: "long", year: "numeric" }),
      weekdayShort: utcFormatter(locale, { weekday: "short" }),
      weekdayLong: utcFormatter(locale, { weekday: "long" }),
      full: utcFormatter(locale, { dateStyle: "full" }),
    }),
    [locale],
  )

  const weeks = monthGrid(focused, weekStartsOn)
  const caption = formats.caption.format(toUtcDate(startOfMonth(focused)))

  const moveTo = (date: CalendarDate, focus: boolean) => {
    shouldFocus.current = focus
    setFocused(date)
  }

  const select = (date: CalendarDate) => {
    if (isDateDisabled(date)) return
    onSelect?.(date)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const intent = intentForKey(e)
    if (intent === undefined) return
    e.preventDefault()
    moveTo(navigate(focused, intent, weekStartsOn), true)
  }

  return (
    <div data-slot="calendar" className={cn("w-fit p-3", className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => moveTo(navigate(focused, "previousMonth", 0), false)}
        >
          <ChevronLeftIcon />
        </Button>
        <div aria-live="polite" className="text-sm font-medium">
          {caption}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => moveTo(navigate(focused, "nextMonth", 0), false)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      <table
        ref={gridRef}
        role="grid"
        aria-label={caption}
        className="border-collapse"
        onKeyDown={onKeyDown}
      >
        <thead>
          <tr>
            {weeks[0].map((d) => (
              <th
                key={d.day}
                scope="col"
                abbr={formats.weekdayLong.format(toUtcDate(d))}
                className="text-muted-foreground size-9 text-xs font-normal"
              >
                {formats.weekdayShort.format(toUtcDate(d))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={`${week[0].year}-${week[0].month}-${week[0].day}`}>
              {week.map((d) => {
                const outside = !isSameMonth(d, focused)
                const isSelected = selected !== undefined && isSameDay(d, selected)
                const isToday = isSameDay(d, today)
                const isFocused = isSameDay(d, focused)
                const disabled = isDateDisabled(d)
                return (
                  <td
                    key={`${d.month}-${d.day}`}
                    className="p-0"
                    aria-selected={isSelected}
                  >
                    <button
                      type="button"
                      tabIndex={isFocused ? 0 : -1}
                      aria-label={formats.full.format(toUtcDate(d))}
                      aria-current={isToday ? "date" : undefined}
                      aria-disabled={disabled || undefined}
                      data-selected={isSelected || undefined}
                      data-today={isToday || undefined}
                      data-outside={outside || undefined}
                      onClick={() => {
                        moveTo(d, false)
                        select(d)
                      }}
                      className={cn(
                        "size-9 rounded-md text-sm outline-none transition-colors",
                        "hover:bg-accent hover:text-accent-foreground",
                        "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                        "data-[today]:bg-accent data-[today]:text-accent-foreground",
                        "data-[outside]:text-muted-foreground",
                        "data-[selected]:bg-primary data-[selected]:text-primary-foreground data-[selected]:hover:bg-primary",
                        "aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent",
                      )}
                    >
                      {d.day}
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

export { Calendar, intentForKey }
export type { CalendarProps }
