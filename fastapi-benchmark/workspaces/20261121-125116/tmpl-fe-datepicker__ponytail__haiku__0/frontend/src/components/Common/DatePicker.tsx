import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

// Blanks before day 1, then each day of the month, padded to whole weeks.
function monthCells(view: Date): (Date | null)[] {
  const year = view.getFullYear()
  const month = view.getMonth()
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (Date | null)[] = Array(new Date(year, month, 1).getDay()).fill(null)
  for (let d = 1; d <= days; d++) cells.push(new Date(year, month, d))
  while (cells.length % 7) cells.push(null)
  return cells
}

interface DatePickerProps {
  id?: string
  value?: Date
  onChange: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState(() => value ?? new Date())
  const ref = React.useRef<HTMLDivElement>(null)

  // Close when clicking outside the picker.
  React.useEffect(() => {
    if (!open) return
    const onMouseDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onMouseDown)
    return () => document.removeEventListener("mousedown", onMouseDown)
  }, [open])

  const toggle = () => {
    // Open on the selected month, or the current one if nothing is selected.
    setView(value ?? new Date())
    setOpen((o) => !o)
  }

  const shiftMonth = (delta: number) =>
    setView((v) => new Date(v.getFullYear(), v.getMonth() + delta, 1))

  const select = (date: Date) => {
    onChange(date)
    setOpen(false)
  }

  const today = new Date()

  return (
    <div
      ref={ref}
      className={cn("relative inline-block", className)}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={cn(
          "w-56 justify-start font-normal",
          !value && "text-muted-foreground",
        )}
      >
        <CalendarDays />
        {value
          ? value.toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })
          : placeholder}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute z-50 mt-1 w-64 rounded-md border p-3 shadow-md"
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
            <span className="text-sm font-medium">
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

          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {monthCells(view).map((date, i) =>
              date ? (
                <Button
                  key={date.getDate()}
                  type="button"
                  variant={value && sameDay(value, date) ? "default" : "ghost"}
                  size="icon-sm"
                  aria-label={date.toDateString()}
                  aria-pressed={value ? sameDay(value, date) : false}
                  onClick={() => select(date)}
                  className={cn(
                    "text-sm font-normal",
                    sameDay(today, date) && "border-primary border",
                  )}
                >
                  {date.getDate()}
                </Button>
              ) : (
                <span key={`blank-${i}`} />
              ),
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
