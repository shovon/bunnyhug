import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Returns a 6-week grid (42 days) for the month containing `month`. */
function getMonthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first)
  start.setDate(1 - first.getDay())
  return Array.from(
    { length: 42 },
    (_, i) =>
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  )
}

interface DatePickerProps {
  value?: Date | null
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  /** Earliest selectable date (inclusive). */
  minDate?: Date
  /** Latest selectable date (inclusive). */
  maxDate?: Date
  className?: string
  id?: string
  "aria-invalid"?: boolean
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  minDate,
  maxDate,
  className,
  id,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [month, setMonth] = React.useState<Date>(value ?? new Date())
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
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

  const toggle = () => {
    if (!open) setMonth(value ?? new Date())
    setOpen((o) => !o)
  }

  const shiftMonth = (delta: number) =>
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))

  const isDisabled = (d: Date) =>
    (!!minDate && d < startOfDay(minDate)) ||
    (!!maxDate && d > startOfDay(maxDate))

  const today = new Date()
  const days = getMonthGrid(month)

  return (
    <div ref={containerRef} className="relative inline-block">
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-invalid={ariaInvalid}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        data-slot="date-picker-trigger"
        className={cn(
          "w-[240px] justify-start text-left font-normal",
          !value && "text-muted-foreground",
          className
        )}
      >
        <CalendarIcon />
        {value
          ? value.toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })
          : placeholder}
      </Button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          data-slot="date-picker-content"
          className="bg-popover text-popover-foreground absolute left-0 z-50 mt-2 w-[280px] rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {month.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w) => (
              <div key={w} className="text-muted-foreground text-xs">
                {w}
              </div>
            ))}
            {days.map((d) => {
              const outside = d.getMonth() !== month.getMonth()
              const selected = !!value && isSameDay(d, value)
              return (
                <button
                  key={d.toISOString()}
                  type="button"
                  disabled={isDisabled(d)}
                  aria-pressed={selected}
                  aria-current={isSameDay(d, today) ? "date" : undefined}
                  onClick={() => {
                    onChange?.(startOfDay(d))
                    setOpen(false)
                  }}
                  className={cn(
                    "hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 size-8 rounded-md text-sm outline-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-30",
                    outside && "text-muted-foreground opacity-60",
                    isSameDay(d, today) && !selected && "bg-accent",
                    selected &&
                      "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground opacity-100"
                  )}
                >
                  {d.getDate()}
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
