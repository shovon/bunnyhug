import * as React from "react"
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

// Cells for one month, Sunday-first. null pads the first and last weeks.
function monthCells(year: number, month: number): (Date | null)[] {
  const lead = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (Date | null)[] = Array(lead).fill(null)
  for (let d = 1; d <= days; d++) cells.push(new Date(year, month, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

type DatePickerProps = {
  id?: string
  value?: Date
  onChange: (date: Date) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  // Month currently shown in the panel, as year + month index.
  const [view, setView] = React.useState(() => {
    const base = value ?? new Date()
    return { year: base.getFullYear(), month: base.getMonth() }
  })
  const rootRef = React.useRef<HTMLDivElement>(null)

  // Close on outside click and Escape while open.
  React.useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const toggle = () => {
    if (!open) {
      const base = value ?? new Date()
      setView({ year: base.getFullYear(), month: base.getMonth() })
    }
    setOpen(!open)
  }

  const shiftMonth = (delta: number) =>
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })

  const select = (date: Date) => {
    onChange(date)
    setOpen(false)
  }

  const label = value
    ? value.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : placeholder

  const today = new Date()
  const monthLabel = new Date(view.year, view.month, 1).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric" }
  )

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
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
          !value && "text-muted-foreground"
        )}
      >
        <Calendar />
        {label}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose a date"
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
            <span className="text-sm font-medium">{monthLabel}</span>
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
            {monthCells(view.year, view.month).map((date, i) => {
              if (!date) return <span key={i} />
              const selected = value !== undefined && sameDay(value, date)
              const isToday = sameDay(today, date)
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={date.toLocaleDateString(undefined, {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                  aria-pressed={selected}
                  onClick={() => select(date)}
                  className={cn(
                    "h-8 w-8 rounded-md text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    selected &&
                      "bg-primary text-primary-foreground hover:bg-primary/90",
                    !selected && isToday && "border border-input"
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
export type { DatePickerProps }
