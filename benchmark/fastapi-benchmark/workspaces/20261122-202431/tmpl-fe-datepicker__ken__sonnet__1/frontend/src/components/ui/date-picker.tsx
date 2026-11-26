import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { monthGrid, parseISO, todayISO } from "@/lib/date"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

interface DatePickerProps {
  /** "YYYY-MM-DD", or "" for none. */
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  /** Inclusive bounds, "YYYY-MM-DD". ISO strings compare correctly as strings. */
  min?: string
  max?: string
  className?: string
  id?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  min,
  max,
  className,
  id,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const rootRef = React.useRef<HTMLDivElement>(null)

  const selected = parseISO(value)
  const now = new Date()
  const [view, setView] = React.useState({
    y: selected?.y ?? now.getFullYear(),
    m: selected?.m ?? now.getMonth(),
  })

  React.useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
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

  const shift = (delta: number) => {
    const dt = new Date(view.y, view.m + delta, 1)
    setView({ y: dt.getFullYear(), m: dt.getMonth() })
  }

  const toggle = () => {
    if (!open && selected) setView({ y: selected.y, m: selected.m })
    setOpen(!open)
  }

  const today = todayISO()
  const title = new Date(view.y, view.m, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  })
  const label = selected
    ? new Date(selected.y, selected.m, selected.d).toLocaleDateString()
    : placeholder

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
          className="bg-popover text-popover-foreground absolute z-50 mt-1 w-64 rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() => shift(-1)}
            >
              <ChevronLeft />
            </Button>
            <span className="text-sm font-medium" aria-live="polite">
              {title}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => shift(1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthGrid(view.y, view.m).map((c) => {
              const out = (min !== undefined && c.iso < min) ||
                (max !== undefined && c.iso > max)
              return (
                <button
                  key={c.iso}
                  type="button"
                  disabled={out}
                  aria-pressed={c.iso === value}
                  aria-label={c.iso}
                  onClick={() => {
                    onChange(c.iso)
                    setOpen(false)
                  }}
                  className={cn(
                    "h-8 rounded-md text-sm hover:bg-accent disabled:pointer-events-none disabled:opacity-30",
                    !c.inMonth && "text-muted-foreground",
                    c.iso === today && "border border-ring",
                    c.iso === value &&
                      "bg-primary text-primary-foreground hover:bg-primary"
                  )}
                >
                  {c.day}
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
