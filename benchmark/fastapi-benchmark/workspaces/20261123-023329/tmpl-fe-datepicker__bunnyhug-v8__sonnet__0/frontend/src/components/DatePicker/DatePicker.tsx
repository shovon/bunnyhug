import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  type IsoDate,
  formatIsoDate,
  isSelectable,
  monthGrid,
  parseIsoDate,
  shiftMonth,
} from "./rules"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

interface DatePickerProps {
  /** ISO date "YYYY-MM-DD", or empty/undefined for no selection. */
  value?: string
  onChange: (value: IsoDate) => void
  min?: IsoDate
  max?: IsoDate
  placeholder?: string
  disabled?: boolean
  className?: string
  id?: string
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  className,
  id,
}: DatePickerProps) {
  const selected = value ? parseIsoDate(value) : null
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => {
    const base = selected ?? new Date()
    return { year: base.getFullYear(), month: base.getMonth() }
  })
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const selectedIso = selected ? formatIsoDate(selected) : null
  const title = new Date(view.year, view.month, 1).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric" },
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
        className={cn(
          "w-full justify-start font-normal",
          !selected && "text-muted-foreground",
        )}
        onClick={() => setOpen((o) => !o)}
      >
        <CalendarIcon />
        {selected ? selected.toLocaleDateString() : placeholder}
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
              onClick={() => setView((v) => shiftMonth(v.year, v.month, -1))}
            >
              <ChevronLeft />
            </Button>
            <span className="text-sm font-medium">{title}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => setView((v) => shiftMonth(v.year, v.month, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="text-muted-foreground grid grid-cols-7 text-center text-xs">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {monthGrid(view.year, view.month).map((d) => {
              const iso = formatIsoDate(d)
              const inMonth = d.getMonth() === view.month
              return (
                <Button
                  key={iso}
                  type="button"
                  size="icon"
                  variant={iso === selectedIso ? "default" : "ghost"}
                  disabled={!isSelectable(d, min, max)}
                  aria-pressed={iso === selectedIso}
                  className={cn("size-8", !inMonth && "text-muted-foreground/50")}
                  onClick={() => {
                    onChange(iso)
                    setOpen(false)
                  }}
                >
                  {d.getDate()}
                </Button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
