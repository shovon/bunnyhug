import { ChevronLeft, ChevronRight } from "lucide-react"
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
  minDate?: Date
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
  const [viewDate, setViewDate] = React.useState(
    () => new Date((selected ?? new Date()).getFullYear(), (selected ?? new Date()).getMonth(), 1),
  )

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const today = new Date()

  const cells: (Date | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1)),
  ]

  const isDisabled = (d: Date) =>
    (minDate !== undefined && d < startOfDay(minDate)) ||
    (maxDate !== undefined && d > startOfDay(maxDate))

  const shiftMonth = (delta: number) =>
    setViewDate(new Date(year, month + delta, 1))

  return (
    <div data-slot="calendar" className={cn("p-3 w-fit", className)}>
      <div className="flex items-center justify-between mb-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-7"
          aria-label="Previous month"
          onClick={() => shiftMonth(-1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <div className="text-sm font-medium" aria-live="polite">
          {viewDate.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-7"
          aria-label="Next month"
          onClick={() => shiftMonth(1)}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-muted-foreground text-xs w-8 py-1">
            {w}
          </div>
        ))}
        {cells.map((date, i) =>
          date ? (
            <Button
              key={date.getTime()}
              type="button"
              variant={selected && isSameDay(date, selected) ? "default" : "ghost"}
              size="icon"
              className={cn(
                "size-8 p-0 font-normal",
                isSameDay(date, today) &&
                  !(selected && isSameDay(date, selected)) &&
                  "border border-input",
              )}
              disabled={isDisabled(date)}
              aria-pressed={!!selected && isSameDay(date, selected)}
              onClick={() => onSelect?.(date)}
            >
              {date.getDate()}
            </Button>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: static filler cells
            <div key={`empty-${i}`} className="size-8" />
          ),
        )}
      </div>
    </div>
  )
}

export { Calendar }
