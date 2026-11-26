import * as React from "react"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  isSameDay,
  isWithin,
  monthGrid,
  startOfDay,
  toISODate,
} from "@/lib/calendar"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

type CalendarProps = {
  value?: Date
  onSelect: (date: Date) => void
  min?: Date
  max?: Date
  className?: string
}

function Calendar({ value, onSelect, min, max, className }: CalendarProps) {
  const [month, setMonth] = React.useState(() => value ?? new Date())
  const today = new Date()
  const title = month.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })

  return (
    <div data-slot="calendar" className={cn("w-64 p-3", className)}>
      <div className="mb-2 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => setMonth(addMonths(month, -1))}
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm font-medium" aria-live="polite">
          {title}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => setMonth(addMonths(month, 1))}
        >
          <ChevronRight />
        </Button>
      </div>
      <table className="w-full border-collapse" role="grid">
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th
                key={d}
                className="text-muted-foreground size-8 text-xs font-normal"
              >
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week) => (
            <tr key={toISODate(week[0].date)}>
              {week.map(({ date, inMonth }) => {
                const selected = !!value && isSameDay(date, value)
                return (
                  <td key={toISODate(date)} className="p-0 text-center">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant={selected ? "default" : "ghost"}
                      disabled={!isWithin(date, min, max)}
                      aria-pressed={selected}
                      aria-label={date.toDateString()}
                      className={cn(
                        "font-normal",
                        !inMonth && !selected && "text-muted-foreground/50",
                        isSameDay(date, today) &&
                          !selected &&
                          "border-primary border",
                      )}
                      onClick={() => onSelect(startOfDay(date))}
                    >
                      {date.getDate()}
                    </Button>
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

type DatePickerProps = {
  value?: Date
  onChange: (date: Date) => void
  min?: Date
  max?: Date
  placeholder?: string
  disabled?: boolean
  id?: string
  className?: string
}

function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  id,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={ref} data-slot="date-picker" className="relative inline-block">
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "w-56 justify-start font-normal",
          !value && "text-muted-foreground",
          className,
        )}
        onClick={() => setOpen((o) => !o)}
      >
        <CalendarIcon />
        {value ? value.toLocaleDateString() : placeholder}
      </Button>
      {open && (
        <div
          role="dialog"
          className="bg-popover text-popover-foreground absolute left-0 z-50 mt-1 rounded-md border shadow-md"
        >
          <Calendar
            value={value}
            min={min}
            max={max}
            onSelect={(d) => {
              onChange(d)
              setOpen(false)
            }}
          />
        </div>
      )}
    </div>
  )
}

export { Calendar, DatePicker }
