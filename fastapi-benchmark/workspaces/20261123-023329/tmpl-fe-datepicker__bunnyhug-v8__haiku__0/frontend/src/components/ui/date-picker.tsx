import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  buildMonthGrid,
  isDateDisabled,
  isSameDay,
  startOfDay,
  startOfMonth,
} from "@/lib/date"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

export type DatePickerProps = {
  id?: string
  value?: Date
  onChange: (date: Date | undefined) => void
  min?: Date
  max?: Date
  disabled?: boolean
  placeholder?: string
  className?: string
  "aria-invalid"?: boolean
}

function formatLabel(date: Date): string {
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

function monthTitle(date: Date): string {
  return date.toLocaleDateString(undefined, { year: "numeric", month: "long" })
}

function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  disabled = false,
  placeholder = "Pick a date",
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [viewMonth, setViewMonth] = React.useState(() =>
    startOfMonth(value ?? new Date())
  )
  const containerRef = React.useRef<HTMLDivElement>(null)
  const bounds = { min, max }
  const today = startOfDay(new Date())

  function toggle() {
    if (!open) setViewMonth(startOfMonth(value ?? new Date()))
    setOpen(!open)
  }

  function shiftMonth(delta: number) {
    setViewMonth(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1)
    )
  }

  function select(day: Date) {
    onChange(startOfDay(day))
    setOpen(false)
  }

  React.useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const grid = buildMonthGrid(viewMonth.getFullYear(), viewMonth.getMonth())

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        onClick={toggle}
        className={cn(
          "w-[240px] justify-start font-normal",
          !value && "text-muted-foreground"
        )}
      >
        <CalendarIcon className="size-4 opacity-50" />
        {value ? formatLabel(value) : placeholder}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute z-50 mt-1 w-[280px] rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
            <span className="text-sm font-medium">{monthTitle(viewMonth)}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRightIcon className="size-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((name) => (
              <div key={name} className="py-1">
                {name}
              </div>
            ))}
            {grid.map((day) => {
              const inMonth = day.getMonth() === viewMonth.getMonth()
              const selected = value !== undefined && isSameDay(day, value)
              const disabledDay = isDateDisabled(day, bounds)
              return (
                <button
                  key={day.getTime()}
                  type="button"
                  disabled={disabledDay}
                  aria-label={formatLabel(day)}
                  aria-selected={selected}
                  onClick={() => select(day)}
                  className={cn(
                    "h-8 w-8 rounded-md text-sm transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40",
                    !inMonth && "text-muted-foreground opacity-60",
                    isSameDay(day, today) && "border border-input",
                    selected &&
                      "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground"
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
