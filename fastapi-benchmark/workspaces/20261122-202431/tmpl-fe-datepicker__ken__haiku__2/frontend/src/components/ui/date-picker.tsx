import * as React from "react"
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// Sunday-first grid of 6 weeks (42 cells) covering the month of year/month.
// Cells outside the month are included so the grid is always full.
export function monthGrid(year: number, month: number): Date[] {
  const offset = 1 - new Date(year, month, 1).getDay()
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, offset + i))
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

// 2024-01-07 was a Sunday; walk seven days from it to get localized weekday labels.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  new Date(2024, 0, 7 + i).toLocaleDateString(undefined, { weekday: "short" })
)

type DatePickerProps = {
  value?: Date
  onChange: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  id?: string
  className?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  id,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  // Month currently shown in the popover; reset to the selected value's month on open.
  const [view, setView] = React.useState<Date>(() => value ?? new Date())
  const rootRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const toggle = () => {
    if (!open) setView(value ?? new Date())
    setOpen(!open)
  }

  const shiftMonth = (months: number) =>
    setView((v) => new Date(v.getFullYear(), v.getMonth() + months, 1))

  const select = (date: Date) => {
    onChange(date)
    setOpen(false)
  }

  const today = new Date()
  const grid = monthGrid(view.getFullYear(), view.getMonth())

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={cn("w-full justify-start font-normal", !value && "text-muted-foreground")}
      >
        <CalendarIcon />
        {value
          ? value.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
          : placeholder}
      </Button>

      {/* ken: popover is plain absolute positioning, no flip/collision; move to a Popper when a clipping container shows up */}
      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute z-50 mt-1 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft />
            </Button>
            <span className="text-sm font-medium" aria-live="polite">
              {view.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight />
            </Button>
          </div>

          <div className="text-muted-foreground grid grid-cols-7 gap-1 text-center text-xs">
            {WEEKDAYS.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {grid.map((date) => {
              const selected = value !== undefined && isSameDay(date, value)
              const outside = date.getMonth() !== view.getMonth()
              const isToday = isSameDay(date, today)
              return (
                <button
                  key={date.getTime()}
                  type="button"
                  aria-label={date.toLocaleDateString(undefined, { dateStyle: "full" })}
                  aria-pressed={selected}
                  onClick={() => select(date)}
                  className={cn(
                    "h-8 w-8 rounded-md text-sm transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                    outside && "text-muted-foreground opacity-50",
                    selected
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-accent hover:text-accent-foreground",
                    isToday && !selected && "border"
                  )}
                >
                  {date.getDate()}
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
