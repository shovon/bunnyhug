import * as React from "react"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  buildMonthGrid,
  isSameDay,
  parseISODate,
  toISODate,
  type YearMonth,
} from "@/lib/calendar"
import { cn } from "@/lib/utils"

interface DatePickerProps {
  /** ISO date string (YYYY-MM-DD) or empty. */
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  /** 0 = Sunday. */
  weekStart?: number
  disabled?: boolean
  className?: string
  id?: string
  "aria-invalid"?: boolean
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  weekStart = 0,
  disabled,
  className,
  id,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const selected = parseISODate(value)
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState<YearMonth>(() => {
    const base = selected ?? new Date()
    return { year: base.getFullYear(), month: base.getMonth() }
  })
  const rootRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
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

  const today = new Date()
  const weeks = buildMonthGrid(view, weekStart)
  const title = new Date(view.year, view.month, 1).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric" },
  )

  return (
    <div ref={rootRef} data-slot="date-picker" className="relative inline-block">
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-invalid={ariaInvalid}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-[240px] justify-start font-normal",
          !selected && "text-muted-foreground",
          className,
        )}
      >
        <CalendarIcon />
        {selected ? selected.toLocaleDateString() : placeholder}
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
              onClick={() => setView((v) => addMonths(v, -1))}
            >
              <ChevronLeft />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {title}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => setView((v) => addMonths(v, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: 7 }, (_, i) => (
              <div
                key={i}
                className="text-muted-foreground text-xs font-normal"
              >
                {WEEKDAYS[(weekStart + i) % 7]}
              </div>
            ))}
            {weeks.flat().map((day) => {
              const outside = day.getMonth() !== view.month
              const isSelected = !!selected && isSameDay(day, selected)
              return (
                <Button
                  key={day.getTime()}
                  type="button"
                  size="icon"
                  variant={isSelected ? "default" : "ghost"}
                  aria-pressed={isSelected}
                  aria-current={isSameDay(day, today) ? "date" : undefined}
                  className={cn(
                    "size-8 text-sm font-normal",
                    outside && !isSelected && "text-muted-foreground opacity-50",
                    isSameDay(day, today) && !isSelected && "border",
                  )}
                  onClick={() => {
                    onChange?.(toISODate(day))
                    setOpen(false)
                  }}
                >
                  {day.getDate()}
                </Button>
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
