import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  buildMonthGrid,
  type DateBounds,
  formatISODate,
  isDisabledDate,
  isSameDay,
  startOfMonth,
} from "@/lib/date-picker"
import { cn } from "@/lib/utils"

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

type DatePickerProps = DateBounds & {
  id?: string
  value?: Date
  onChange: (date: Date | undefined) => void
  disabled?: boolean
  placeholder?: string
  className?: string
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
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState(() => startOfMonth(value ?? new Date()))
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

  const toggle = () => {
    if (!open) setView(startOfMonth(value ?? new Date()))
    setOpen(!open)
  }

  const select = (date: Date) => {
    if (isDisabledDate(date, { min, max })) return
    onChange(date)
    setOpen(false)
  }

  const monthLabel = view.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-slot="date-picker-trigger"
        onClick={toggle}
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground"
        )}
      >
        <CalendarIcon className="size-4 opacity-50" />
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
          data-slot="date-picker-content"
          className="bg-popover text-popover-foreground absolute z-50 mt-1 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="flex items-center justify-between pb-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() => setView((v) => addMonths(v, -1))}
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {monthLabel}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => setView((v) => addMonths(v, 1))}
            >
              <ChevronRightIcon className="size-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {WEEKDAY_LABELS.map((label) => (
              <div key={label} className="text-muted-foreground py-1">
                {label}
              </div>
            ))}
            {buildMonthGrid(view)
              .flat()
              .map(({ date, inMonth }) => {
                const selected = value !== undefined && isSameDay(date, value)
                const blocked = isDisabledDate(date, { min, max })
                return (
                  <button
                    key={formatISODate(date)}
                    type="button"
                    disabled={blocked}
                    aria-pressed={selected}
                    aria-label={date.toLocaleDateString(undefined, {
                      weekday: "long",
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                    onClick={() => select(date)}
                    className={cn(
                      "h-8 w-8 rounded-md text-sm transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                      !inMonth && "text-muted-foreground/50",
                      selected
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-accent hover:text-accent-foreground",
                      blocked && "pointer-events-none opacity-40"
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
