import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

function sameDay(a?: Date, b?: Date) {
  return (
    !!a &&
    !!b &&
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

// Local-time key; toISOString would shift the day across UTC.
function dayKey(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${d.getFullYear()}-${m}-${day}`
}

// Six fixed weeks starting on the Sunday on/before the 1st: the grid never
// changes height between months.
function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1)
  const start = addDays(first, -first.getDay())
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

const KEY_STEP: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

type DatePickerProps = {
  value?: Date
  onChange: (date: Date) => void
  placeholder?: string
  disabled?: boolean
  id?: string
  className?: string
  "aria-invalid"?: boolean
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  id,
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [focus, setFocus] = React.useState<Date>(() => value ?? new Date())
  const rootRef = React.useRef<HTMLDivElement>(null)
  const gridRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)

  const close = React.useCallback((refocus: boolean) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }, [])

  // Close on any press outside the picker.
  React.useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false)
    }
    document.addEventListener("pointerdown", onDown)
    return () => document.removeEventListener("pointerdown", onDown)
  }, [open, close])

  // Move DOM focus to the roving day on open and on arrow keys only, so
  // clicking the month arrows leaves focus on the arrow.
  const pullFocus = React.useRef(false)
  React.useEffect(() => {
    if (!open || !pullFocus.current) return
    pullFocus.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(focus)}"]`)
      ?.focus()
  }, [open, focus])

  const today = new Date()
  const year = focus.getFullYear()
  const month = focus.getMonth()
  const days = monthGrid(year, month)
  const title = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })

  const shiftMonth = (n: number) => {
    // Clamp the day so Jan 31 + 1 month lands on Feb 28/29, not Mar 3.
    const last = new Date(year, month + n + 1, 0).getDate()
    setFocus(new Date(year, month + n, Math.min(focus.getDate(), last)))
  }

  const select = (d: Date) => {
    onChange(d)
    close(true)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault()
      close(true)
      return
    }
    const step = KEY_STEP[e.key]
    if (step === undefined) return
    e.preventDefault()
    pullFocus.current = true
    setFocus(addDays(focus, step))
  }

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        onClick={() => {
          if (open) return close(false)
          pullFocus.current = true
          setFocus(value ?? new Date())
          setOpen(true)
        }}
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground",
        )}
      >
        <CalendarIcon />
        {value
          ? value.toLocaleDateString(undefined, { dateStyle: "medium" })
          : placeholder}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          onKeyDown={onKeyDown}
          className="bg-popover text-popover-foreground absolute left-0 top-full z-50 mt-1 w-max rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft />
            </Button>
            <div aria-live="polite" className="text-sm font-medium">
              {title}
            </div>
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

          <div ref={gridRef} role="grid" aria-label={title}>
            <div role="row" className="grid grid-cols-7">
              {WEEKDAYS.map((w) => (
                <div
                  key={w}
                  role="columnheader"
                  className="text-muted-foreground flex size-8 items-center justify-center text-xs"
                >
                  {w}
                </div>
              ))}
            </div>
            {[0, 1, 2, 3, 4, 5].map((week) => (
              <div key={week} role="row" className="grid grid-cols-7">
                {days.slice(week * 7, week * 7 + 7).map((d) => {
                  const selected = sameDay(d, value)
                  const outside = d.getMonth() !== month
                  return (
                    <div key={dayKey(d)} role="gridcell" aria-selected={selected}>
                      <Button
                        type="button"
                        variant={selected ? "default" : "ghost"}
                        size="icon-sm"
                        data-day={dayKey(d)}
                        tabIndex={sameDay(d, focus) ? 0 : -1}
                        aria-label={d.toLocaleDateString(undefined, {
                          dateStyle: "full",
                        })}
                        aria-current={sameDay(d, today) ? "date" : undefined}
                        onClick={() => select(d)}
                        className={cn(
                          "font-normal",
                          outside && !selected && "text-muted-foreground",
                          sameDay(d, today) && !selected && "bg-accent",
                        )}
                      >
                        {d.getDate()}
                      </Button>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
export type { DatePickerProps }
