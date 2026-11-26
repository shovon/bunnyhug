import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { monthGrid, sameDay } from "@/lib/calendar"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

interface DatePickerProps {
  value?: Date
  onChange: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  id?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  className,
  id,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState(() => value ?? new Date())
  const root = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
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

  const year = view.getFullYear()
  const month = view.getMonth()
  const today = new Date()
  const shift = (n: number) => setView(new Date(year, month + n, 1))

  return (
    <div ref={root} className={cn("relative inline-block", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground",
        )}
        onClick={() => {
          if (!open) setView(value ?? new Date())
          setOpen(!open)
        }}
      >
        <CalendarIcon />
        {value ? value.toLocaleDateString() : placeholder}
      </Button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute left-0 top-full z-50 mt-1 w-64 rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => shift(-1)}
            >
              <ChevronLeft />
            </Button>
            <span className="text-sm font-medium" aria-live="polite">
              {view.toLocaleString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => shift(1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthGrid(year, month).map((d) => (
              <Button
                key={d.getTime()}
                type="button"
                size="icon-sm"
                variant={sameDay(d, value) ? "default" : "ghost"}
                aria-label={d.toDateString()}
                aria-pressed={sameDay(d, value)}
                aria-current={sameDay(d, today) ? "date" : undefined}
                className={cn(
                  "font-normal",
                  d.getMonth() !== month && "text-muted-foreground opacity-50",
                  sameDay(d, today) &&
                    !sameDay(d, value) &&
                    "border border-primary",
                )}
                onClick={() => {
                  onChange(d)
                  setOpen(false)
                }}
              >
                {d.getDate()}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
