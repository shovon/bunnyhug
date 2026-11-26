import * as React from "react"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// Values are local calendar dates as "YYYY-MM-DD" strings, never Date
// objects: no timezone shifts, and they go straight into forms and JSON.

const pad = (n: number) => String(n).padStart(2, "0")
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

function parse(s?: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "")
  if (!match) return null
  const [y, m, d] = [+match[1], +match[2] - 1, +match[3]]
  const dt = new Date(y, m, d)
  // reject overflow like 2024-02-31
  if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d)
    return null
  return { y, m, d }
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

interface DatePickerProps {
  value?: string
  onChange: (value: string) => void
  min?: string
  max?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  id?: string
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
}: DatePickerProps) {
  const selected = parse(value)
  const today = new Date()
  const [open, setOpen] = React.useState(false)
  // month being viewed; m may go out of 0..11, Date normalizes it
  const [view, setView] = React.useState(() => ({
    y: selected?.y ?? today.getFullYear(),
    m: selected?.m ?? today.getMonth(),
  }))
  const root = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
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

  const first = new Date(view.y, view.m, 1)
  const year = first.getFullYear()
  const month = first.getMonth()
  const lead = first.getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ]

  const shift = (delta: number) =>
    setView({ y: year, m: month + delta })

  const toggle = () => {
    if (!open && selected) setView({ y: selected.y, m: selected.m })
    setOpen(!open)
  }

  const label = selected
    ? new Date(selected.y, selected.m, selected.d).toLocaleDateString(
        undefined,
        { year: "numeric", month: "short", day: "numeric" }
      )
    : placeholder

  return (
    <div ref={root} className={cn("relative inline-block", className)}>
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
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => shift(-1)}
            >
              <ChevronLeft />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {first.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => shift(1)}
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
            {cells.map((d, i) => {
              if (d === null) return <div key={`b${i}`} />
              const s = fmt(year, month, d)
              const off = (!!min && s < min) || (!!max && s > max)
              const isSel = s === value
              const isToday =
                s ===
                fmt(today.getFullYear(), today.getMonth(), today.getDate())
              return (
                <Button
                  key={s}
                  type="button"
                  size="icon-sm"
                  variant={isSel ? "default" : "ghost"}
                  disabled={off}
                  aria-pressed={isSel}
                  aria-current={isToday ? "date" : undefined}
                  className={cn(isToday && !isSel && "border")}
                  onClick={() => {
                    onChange(s)
                    setOpen(false)
                  }}
                >
                  {d}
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
