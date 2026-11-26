import * as React from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  addMonths,
  isWithin,
  monthGrid,
  parseIso,
  toIso,
} from "@/lib/calendar"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

type DatePickerProps = {
  /** ISO date ("YYYY-MM-DD") or empty/undefined for no selection. */
  value?: string
  onChange: (value: string) => void
  min?: string
  max?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  id?: string
  locale?: string
}

function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  className,
  id,
  locale,
}: DatePickerProps) {
  const selected = value ? parseIso(value) : null
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState(() => {
    const now = new Date()
    return {
      year: selected?.year ?? now.getFullYear(),
      month: selected?.month ?? now.getMonth() + 1,
    }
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

  const toggle = () => {
    if (!open && selected) {
      setView({ year: selected.year, month: selected.month })
    }
    setOpen(!open)
  }

  const shift = (delta: number) =>
    setView((v) => addMonths(v.year, v.month, delta))

  const monthLabel = new Date(
    Date.UTC(view.year, view.month - 1, 1)
  ).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" })

  const label = selected
    ? new Date(
        Date.UTC(selected.year, selected.month - 1, selected.day)
      ).toLocaleDateString(locale, { dateStyle: "medium", timeZone: "UTC" })
    : placeholder

  const today = new Date()
  const todayIso = toIso(
    today.getFullYear(),
    today.getMonth() + 1,
    today.getDate()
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
          "w-full justify-start font-normal",
          !selected && "text-muted-foreground"
        )}
      >
        <CalendarIcon />
        {label}
      </Button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute left-0 z-50 mt-2 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() => shift(-1)}
            >
              <ChevronLeftIcon />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {monthLabel}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => shift(1)}
            >
              <ChevronRightIcon />
            </Button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs">
            {WEEKDAYS.map((d) => (
              <div key={d} className="text-muted-foreground py-1">
                {d}
              </div>
            ))}
            {monthGrid(view.year, view.month).flat().map((d) => {
              const isSelected = d.iso === value
              const allowed = isWithin(d.iso, min, max)
              return (
                <button
                  key={d.iso}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={isSelected}
                  aria-label={d.iso}
                  onClick={() => {
                    onChange(d.iso)
                    setOpen(false)
                  }}
                  className={cn(
                    "hover:bg-accent focus-visible:ring-ring/50 h-9 rounded-md text-sm outline-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-30",
                    !d.inMonth && "text-muted-foreground",
                    d.iso === todayIso && "border-input border",
                    isSelected &&
                      "bg-primary text-primary-foreground hover:bg-primary"
                  )}
                >
                  {d.day}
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
