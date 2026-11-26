import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  addMonths,
  buildMonthGrid,
  formatDisplayDate,
  formatISODate,
  formatMonthYear,
  isDateDisabled,
  isSameDay,
  startOfDay,
  startOfMonth,
  type DateBounds,
  type WeekStart,
} from "./dateUtils"

export interface DatePickerProps extends DateBounds {
  value?: Date | null
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  id?: string
  /** When set, a hidden input carries the selected date as YYYY-MM-DD for native forms. */
  name?: string
  weekStartsOn?: WeekStart
  "aria-invalid"?: boolean
  className?: string
}

function DatePicker({
  value = null,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled = false,
  id,
  name,
  weekStartsOn = 0,
  "aria-invalid": ariaInvalid,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState(() => startOfMonth(value ?? new Date()))
  const rootRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [open])

  const toggle = () => {
    if (!open) setView(startOfMonth(value ?? new Date()))
    setOpen((o) => !o)
  }

  const select = (day: Date) => {
    if (isDateDisabled(day, { min, max })) return
    onChange?.(startOfDay(day))
    setOpen(false)
  }

  const grid = buildMonthGrid(view.getFullYear(), view.getMonth(), weekStartsOn)
  const today = startOfDay(new Date())

  return (
    <div
      ref={rootRef}
      className={cn("relative inline-block", className)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false)
      }}
    >
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid || undefined}
        onClick={toggle}
        className={cn(
          "w-[240px] justify-start font-normal",
          !value && "text-muted-foreground"
        )}
      >
        <CalendarIcon />
        {value ? formatDisplayDate(value) : placeholder}
      </Button>

      {name && (
        <input
          type="hidden"
          name={name}
          value={value ? formatISODate(value) : ""}
        />
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute z-50 mt-2 w-[280px] rounded-md border p-3 shadow-md"
        >
          <div className="flex items-center justify-between pb-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => setView((v) => addMonths(v, -1))}
            >
              <ChevronLeftIcon />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {formatMonthYear(view)}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => setView((v) => addMonths(v, 1))}
            >
              <ChevronRightIcon />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {grid.slice(0, 7).map((day) => (
              <div
                key={day.getDay()}
                aria-hidden="true"
                className="text-muted-foreground py-1 text-xs"
              >
                {day.toLocaleDateString(undefined, { weekday: "narrow" })}
              </div>
            ))}

            {grid.map((day) => {
              const outside = day.getMonth() !== view.getMonth()
              const selected = value !== null && isSameDay(day, value)
              const isToday = isSameDay(day, today)
              const blocked = isDateDisabled(day, { min, max })
              return (
                <button
                  key={formatISODate(day)}
                  type="button"
                  disabled={blocked}
                  aria-label={formatDisplayDate(day)}
                  aria-pressed={selected}
                  onClick={() => select(day)}
                  className={cn(
                    "h-8 w-full rounded-md text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    "hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40",
                    outside && "text-muted-foreground",
                    isToday && !selected && "border border-input",
                    selected &&
                      "bg-primary text-primary-foreground hover:bg-primary/90"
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
