import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

interface CalendarProps {
  selected?: Date
  onSelect?: (date: Date) => void
  /** Dates before this are disabled. */
  minDate?: Date
  /** Dates after this are disabled. */
  maxDate?: Date
  className?: string
}

function Calendar({
  selected,
  onSelect,
  minDate,
  maxDate,
  className,
}: CalendarProps) {
  const [month, setMonth] = React.useState(() => {
    const base = selected ?? new Date()
    return new Date(base.getFullYear(), base.getMonth(), 1)
  })

  const today = new Date()
  const firstWeekday = month.getDay()
  const daysInMonth = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate()

  const cells: (Date | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
    ),
  ]

  const isDisabled = (d: Date) =>
    (minDate && d < startOfDay(minDate)) || (maxDate && d > startOfDay(maxDate))

  const shiftMonth = (delta: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1))

  return (
    <div data-slot="calendar" className={cn("p-3 w-fit", className)}>
      <div className="flex items-center justify-between mb-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => shiftMonth(-1)}
        >
          <ChevronLeftIcon />
        </Button>
        <div className="text-sm font-medium" aria-live="polite">
          {month.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => shiftMonth(1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-muted-foreground text-xs size-8 leading-8">
            {w}
          </div>
        ))}
        {cells.map((date, i) =>
          date ? (
            <Button
              // biome-ignore lint/suspicious/noArrayIndexKey: stable grid positions
              key={i}
              type="button"
              size="icon-sm"
              variant={selected && isSameDay(date, selected) ? "default" : "ghost"}
              className={cn(
                "font-normal",
                isSameDay(date, today) &&
                  !(selected && isSameDay(date, selected)) &&
                  "bg-accent text-accent-foreground",
              )}
              disabled={!!isDisabled(date)}
              aria-label={date.toDateString()}
              aria-pressed={!!selected && isSameDay(date, selected)}
              onClick={() => onSelect?.(date)}
            >
              {date.getDate()}
            </Button>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: stable grid positions
            <div key={i} className="size-8" />
          ),
        )}
      </div>
    </div>
  )
}

export { Calendar }
