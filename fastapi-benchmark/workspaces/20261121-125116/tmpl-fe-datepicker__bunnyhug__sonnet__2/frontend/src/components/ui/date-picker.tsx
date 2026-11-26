import * as React from "react"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  isSameDay,
  monthGrid,
  startOfDay,
} from "@/lib/calendar"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

type CalendarProps = {
  value?: Date
  onChange: (date: Date) => void
  min?: Date
  max?: Date
  className?: string
}

function Calendar({ value, onChange, min, max, className }: CalendarProps) {
  const [month, setMonth] = React.useState(() => value ?? new Date())
  const today = new Date()
  const title = month.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })

  const disabled = (d: Date) =>
    (min !== undefined && d < startOfDay(min)) ||
    (max !== undefined && d > startOfDay(max))

  return (
    <div data-slot="calendar" className={cn("p-3", className)}>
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
      <table className="border-collapse" role="grid">
        <thead>
          <tr>
            {WEEKDAYS.map((w) => (
              <th
                key={w}
                className="size-8 text-xs font-normal text-muted-foreground"
              >
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week) => (
            <tr key={week[0].date.toISOString()}>
              {week.map(({ date, inMonth }) => {
                const selected = value !== undefined && isSameDay(date, value)
                return (
                  <td key={date.getTime()} className="p-0">
                    <Button
                      type="button"
                      variant={selected ? "default" : "ghost"}
                      size="icon-sm"
                      disabled={disabled(date)}
                      aria-pressed={selected}
                      aria-current={isSameDay(date, today) ? "date" : undefined}
                      className={cn(
                        "font-normal",
                        !inMonth && !selected && "text-muted-foreground/50",
                        isSameDay(date, today) && !selected && "border",
                      )}
                      onClick={() => onChange(date)}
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
  onChange: (date: Date | undefined) => void
  placeholder?: string
  min?: Date
  max?: Date
  disabled?: boolean
  className?: string
  id?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  min,
  max,
  disabled,
  className,
  id,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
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
        onClick={() => setOpen((o) => !o)}
      >
        <CalendarIcon />
        {value ? value.toLocaleDateString() : placeholder}
      </Button>
      {open && (
        <div
          role="dialog"
          className="absolute left-0 top-full z-50 mt-1 rounded-md border bg-popover text-popover-foreground shadow-md"
        >
          <Calendar
            value={value}
            min={min}
            max={max}
            onChange={(d) => {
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
