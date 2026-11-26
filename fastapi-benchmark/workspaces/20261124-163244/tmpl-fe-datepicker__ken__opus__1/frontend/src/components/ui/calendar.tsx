import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// All date math is local-time, day-granular, via the Date constructor's
// own overflow handling (new Date(2026, 0, 32) is Feb 1). No library needed.

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

// Clamp the day so Jan 31 + 1 month is Feb 28/29, not Mar 3.
function addMonths(d: Date, n: number) {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last))
}

function sameDay(a: Date | undefined, b: Date) {
  return (
    !!a &&
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

const KEY_MOVES: Record<string, (d: Date) => Date> = {
  ArrowLeft: (d) => addDays(d, -1),
  ArrowRight: (d) => addDays(d, 1),
  ArrowUp: (d) => addDays(d, -7),
  ArrowDown: (d) => addDays(d, 7),
  Home: (d) => addDays(d, -d.getDay()),
  End: (d) => addDays(d, 6 - d.getDay()),
  PageUp: (d) => addMonths(d, -1),
  PageDown: (d) => addMonths(d, 1),
}

type CalendarProps = {
  selected?: Date
  onSelect: (date: Date) => void
  autoFocus?: boolean
  className?: string
}

function Calendar({
  selected,
  onSelect,
  autoFocus = false,
  className,
}: CalendarProps) {
  // The focused day is the only view state; the visible month follows it.
  const [focused, setFocused] = React.useState(() => selected ?? new Date())
  const wantFocus = React.useRef(autoFocus)
  const grid = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!wantFocus.current) return
    wantFocus.current = false
    grid.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(focused)}"]`)
      ?.focus({ preventScroll: true })
  }, [focused])

  const month = new Date(focused.getFullYear(), focused.getMonth(), 1)
  const start = addDays(month, -month.getDay())
  // ken: fixed 6x7 grid, every month fits; no variable-row logic.
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const today = new Date()
  const monthLabel = month.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })

  function onKeyDown(e: React.KeyboardEvent) {
    const move = KEY_MOVES[e.key]
    if (!move) return
    e.preventDefault()
    wantFocus.current = true
    setFocused(move(focused))
  }

  return (
    <div data-slot="calendar" className={cn("w-fit p-3", className)}>
      <div className="flex items-center justify-between pb-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => setFocused(addMonths(focused, -1))}
        >
          <ChevronLeftIcon />
        </Button>
        <div className="text-sm font-medium" aria-live="polite">
          {monthLabel}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => setFocused(addMonths(focused, 1))}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      <div
        role="grid"
        aria-label={monthLabel}
        ref={grid}
        onKeyDown={onKeyDown}
      >
        <div role="row" className="flex gap-1">
          {WEEKDAYS.map((w) => (
            <div
              key={w}
              role="columnheader"
              className="text-muted-foreground w-8 text-center text-xs font-normal"
            >
              {w}
            </div>
          ))}
        </div>
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div key={row} role="row" className="mt-1 flex gap-1">
            {days.slice(row * 7, row * 7 + 7).map((d) => {
              const isSelected = sameDay(selected, d)
              const isToday = sameDay(today, d)
              const outside = d.getMonth() !== month.getMonth()
              return (
                <div key={dayKey(d)} role="gridcell" aria-selected={isSelected}>
                  <button
                    type="button"
                    data-day={dayKey(d)}
                    tabIndex={sameDay(focused, d) ? 0 : -1}
                    aria-label={d.toLocaleDateString(undefined, {
                      dateStyle: "full",
                    })}
                    aria-current={isToday ? "date" : undefined}
                    onClick={() => {
                      setFocused(d)
                      onSelect(d)
                    }}
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "icon-sm" }),
                      "font-normal",
                      outside && "text-muted-foreground opacity-50",
                      isToday && !isSelected && "bg-accent text-accent-foreground",
                      isSelected &&
                        "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
                    )}
                  >
                    {d.getDate()}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export { Calendar }
