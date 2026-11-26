import * as React from "react"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// Value is a local-date string "YYYY-MM-DD" (or ""), so no timezone shifts
// and it drops straight into forms and JSON.

const pad = (n: number) => String(n).padStart(2, "0")
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

function parse(s: string | undefined): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "")
  if (!m) return null
  const [y, mo, d] = [+m[1], +m[2] - 1, +m[3]]
  const t = new Date(y, mo, d)
  // reject rollovers like 2024-02-31
  if (t.getFullYear() !== y || t.getMonth() !== mo || t.getDate() !== d)
    return null
  return [y, mo, d]
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] // prettier-ignore
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

interface DatePickerProps {
  value?: string
  onChange: (value: string) => void
  min?: string
  max?: string
  placeholder?: string
  disabled?: boolean
  id?: string
  className?: string
}

function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  id,
  className,
}: DatePickerProps) {
  const sel = parse(value)
  const now = new Date()
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState({
    y: sel?.[0] ?? now.getFullYear(),
    m: sel?.[1] ?? now.getMonth(),
  })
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

  const shift = (delta: number) =>
    setView(({ y, m }) => {
      const t = new Date(y, m + delta, 1)
      return { y: t.getFullYear(), m: t.getMonth() }
    })

  const lead = new Date(view.y, view.m, 1).getDay()
  const count = new Date(view.y, view.m + 1, 0).getDate()
  const today = fmt(now.getFullYear(), now.getMonth(), now.getDate())
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: count }, (_, i) => i + 1),
  ]

  return (
    <div ref={root} className={cn("relative inline-block", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-full justify-start font-normal",
          !sel && "text-muted-foreground",
        )}
      >
        <CalendarIcon />
        {sel ? value : placeholder}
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
              {MONTHS[view.m]} {view.y}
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
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {DAYS.map((d) => (
              <div key={d} className="text-muted-foreground py-1">
                {d}
              </div>
            ))}
            {cells.map((d, i) => {
              if (d === null) return <div key={`b${i}`} />
              const s = fmt(view.y, view.m, d)
              const off = (!!min && s < min) || (!!max && s > max)
              return (
                <Button
                  key={s}
                  type="button"
                  size="icon-sm"
                  variant={s === value ? "default" : "ghost"}
                  disabled={off}
                  aria-pressed={s === value}
                  aria-current={s === today ? "date" : undefined}
                  className={cn(
                    "w-full font-normal",
                    s === today && s !== value && "border",
                  )}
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
