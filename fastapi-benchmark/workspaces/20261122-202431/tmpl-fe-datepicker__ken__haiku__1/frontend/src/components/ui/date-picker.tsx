import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

/** 42 consecutive local dates: the Sunday on or before the 1st, six weeks long. */
export function buildMonthGrid(year: number, month: number): Date[] {
  const start = new Date(year, month, 1 - new Date(year, month, 1).getDay())
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  )
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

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
  const [view, setView] = React.useState(() => startOfMonth(value ?? new Date()))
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
    if (!open) setView(startOfMonth(value ?? new Date()))
    setOpen(!open)
  }

  const shiftMonth = (n: number) =>
    setView(new Date(view.getFullYear(), view.getMonth() + n, 1))

  const select = (day: Date) => {
    onChange(day)
    setOpen(false)
  }

  const today = new Date()
  const label = value
    ? value.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : placeholder

  return (
    <div ref={rootRef} className="relative w-full">
      <Button
        type="button"
        id={id}
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground",
          className,
        )}
      >
        <CalendarDays />
        {label}
      </Button>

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
              {view.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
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

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w) => (
              <span key={w} className="text-muted-foreground text-xs">
                {w}
              </span>
            ))}
            {buildMonthGrid(view.getFullYear(), view.getMonth()).map((day) => {
              const inMonth = day.getMonth() === view.getMonth()
              const selected = value !== undefined && isSameDay(day, value)
              return (
                <button
                  key={day.toDateString()}
                  type="button"
                  aria-label={day.toDateString()}
                  aria-pressed={selected}
                  onClick={() => select(day)}
                  className={cn(
                    "h-8 w-8 rounded-md text-sm transition-colors hover:bg-accent hover:text-accent-foreground",
                    !inMonth && "text-muted-foreground/50",
                    isSameDay(day, today) && !selected && "border",
                    selected &&
                      "bg-primary text-primary-foreground hover:bg-primary/90",
                  )}
                >
                  {day.getDate()}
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
