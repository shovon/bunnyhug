import { Calendar, ChevronLeft, ChevronRight } from "lucide-react"
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react"

import {
  buildMonthGrid,
  clampToRange,
  compareDates,
  formatDisplayDate,
  formatIsoDate,
  formatLongDate,
  formatMonthYear,
  fromJsDate,
  isWithinRange,
  parseIsoDate,
  shiftByKey,
  shiftMonth,
  toRange,
  type CalendarDate,
  WEEKDAY_LABELS,
} from "@/components/DatePicker/calendar"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type DatePickerProps = {
  id?: string
  /** ISO "YYYY-MM-DD", or null when no date is chosen. */
  value: string | null
  /** Receives ISO "YYYY-MM-DD", or null when cleared. */
  onChange: (value: string | null) => void
  min?: string
  max?: string
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  className?: string
}

export function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  invalid,
  className,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  // The cursor is the highlighted day. Its month is the month shown.
  const [cursor, setCursor] = useState<CalendarDate>(() => fromJsDate(new Date()))
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const focusPending = useRef(false)

  const selected = value ? parseIsoDate(value) : null
  const range = toRange(min, max)

  useEffect(() => {
    if (!open || !focusPending.current) return
    focusPending.current = false
    gridRef.current
      ?.querySelector<HTMLButtonElement>("button[data-cursor='true']")
      ?.focus()
  }, [open, cursor])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [open])

  function openPanel() {
    setCursor(clampToRange(selected ?? fromJsDate(new Date()), range))
    focusPending.current = true
    setOpen(true)
  }

  function closePanel() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function choose(date: CalendarDate) {
    onChange(formatIsoDate(date))
    closePanel()
  }

  function moveCursor(next: CalendarDate) {
    setCursor(clampToRange(next, range))
  }

  function handleGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = shiftByKey(cursor, event.key)
    if (next === null) return
    event.preventDefault()
    focusPending.current = true
    moveCursor(next)
  }

  function handleRootKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      event.stopPropagation()
      closePanel()
    }
  }

  return (
    <div
      ref={rootRef}
      className={cn("relative w-full", className)}
      onKeyDown={handleRootKeyDown}
    >
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-invalid={invalid || undefined}
        onClick={() => (open ? closePanel() : openPanel())}
        className={cn(
          "w-full justify-start font-normal",
          !selected && "text-muted-foreground"
        )}
      >
        <Calendar className="opacity-60" />
        {selected ? formatDisplayDate(selected) : placeholder}
      </Button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground absolute left-0 z-50 mt-1 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => moveCursor(shiftMonth(cursor, -1))}
            >
              <ChevronLeft />
            </Button>
            <div className="text-sm font-medium" aria-live="polite">
              {formatMonthYear(cursor)}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => moveCursor(shiftMonth(cursor, 1))}
            >
              <ChevronRight />
            </Button>
          </div>

          <div className="text-muted-foreground grid grid-cols-7 text-center text-xs">
            {WEEKDAY_LABELS.map((label) => (
              <div key={label} className="py-1" aria-hidden="true">
                {label}
              </div>
            ))}
          </div>

          <div
            ref={gridRef}
            role="group"
            aria-label={formatMonthYear(cursor)}
            onKeyDown={handleGridKeyDown}
            className="grid grid-cols-7 gap-1"
          >
            {buildMonthGrid(cursor).map(({ date, inMonth }) => {
              const isCursor = compareDates(date, cursor) === 0
              const isSelected = selected !== null && compareDates(date, selected) === 0
              return (
                <button
                  key={formatIsoDate(date)}
                  type="button"
                  data-cursor={isCursor}
                  tabIndex={isCursor ? 0 : -1}
                  aria-label={formatLongDate(date)}
                  aria-pressed={isSelected}
                  disabled={!isWithinRange(date, range)}
                  onClick={() => choose(date)}
                  className={cn(
                    "h-8 w-9 rounded-md text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40",
                    !inMonth && "text-muted-foreground",
                    isSelected && "bg-primary text-primary-foreground hover:bg-primary/90"
                  )}
                >
                  {date.day}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!selected}
              onClick={() => {
                onChange(null)
                closePanel()
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
