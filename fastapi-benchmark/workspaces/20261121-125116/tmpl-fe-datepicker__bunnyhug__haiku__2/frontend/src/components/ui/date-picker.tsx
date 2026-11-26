import * as React from "react"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  type CalendarDate,
  type IsoDate,
  addDays,
  addMonths,
  buildMonthGrid,
  calendarDateFromLocal,
  clampDate,
  formatDisplayDate,
  formatIsoDate,
  formatMonthLabel,
  isDateInBounds,
  isSameDate,
  isSameMonth,
  parseIsoDate,
  toYearMonth,
} from "@/lib/date"
import { cn } from "@/lib/utils"

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

export type DatePickerProps = {
  id?: string
  /** ISO "YYYY-MM-DD", or undefined when empty. Controlled. */
  value?: IsoDate
  onChange?: (value: IsoDate | undefined) => void
  min?: IsoDate
  max?: IsoDate
  placeholder?: string
  disabled?: boolean
  "aria-invalid"?: boolean
  "aria-describedby"?: string
  className?: string
  /** Clock injection point. Defaults to the system time. */
  now?: () => Date
}

function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  disabled,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  className,
  now = () => new Date(),
}: DatePickerProps) {
  const selected = parseIsoDate(value)
  const minDate = parseIsoDate(min)
  const maxDate = parseIsoDate(max)
  const todayDate = calendarDateFromLocal(now())

  const [open, setOpen] = React.useState(false)
  // The keyboard-focus date. The visible month is always derived from it,
  // so the two can never disagree.
  const [focused, setFocused] = React.useState<CalendarDate>(todayDate)
  const isOpen = open && !disabled

  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const moveFocusToGrid = React.useRef(false)

  const view = toYearMonth(focused)
  const cells = buildMonthGrid(view, 0)

  const openPanel = () => {
    const start = clampDate(selected ?? todayDate, minDate, maxDate)
    setFocused(start)
    moveFocusToGrid.current = true
    setOpen(true)
  }

  const closePanel = (returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) {
      triggerRef.current?.focus()
    }
  }

  const commit = (next: CalendarDate | undefined) => {
    onChange?.(next ? formatIsoDate(next) : undefined)
    closePanel(true)
  }

  // Keyboard navigation moves the focus date. Mouse navigation of the
  // month (prev/next buttons) also goes through here, so the grid stays
  // in bounds and the roving tabindex target is always visible.
  const moveFocus = (next: CalendarDate, focusGrid: boolean) => {
    const clamped = clampDate(next, minDate, maxDate)
    if (isSameDate(clamped, focused)) {
      return
    }
    moveFocusToGrid.current = focusGrid
    setFocused(clamped)
  }

  const shiftView = (delta: number) => {
    moveFocus(addMonths(focused, delta), false)
  }

  // Runs after render. Only moves DOM focus when keyboard navigation asked for it.
  React.useEffect(() => {
    if (!isOpen || !moveFocusToGrid.current) {
      return
    }
    moveFocusToGrid.current = false
    panelRef.current
      ?.querySelector<HTMLButtonElement>('button[data-day][tabindex="0"]')
      ?.focus()
  }, [isOpen, focused])

  // Close on pointer down outside the picker.
  React.useEffect(() => {
    if (!isOpen) {
      return
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [isOpen])

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault()
      closePanel(true)
      return
    }
    let next: CalendarDate
    switch (event.key) {
      case "ArrowLeft":
        next = addDays(focused, -1)
        break
      case "ArrowRight":
        next = addDays(focused, 1)
        break
      case "ArrowUp":
        next = addDays(focused, -7)
        break
      case "ArrowDown":
        next = addDays(focused, 7)
        break
      case "PageUp":
        next = addMonths(focused, -1)
        break
      case "PageDown":
        next = addMonths(focused, 1)
        break
      default:
        return
    }
    event.preventDefault()
    moveFocus(next, true)
  }

  return (
    <div ref={rootRef} className="relative w-full">
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        onClick={() => (isOpen ? closePanel(false) : openPanel())}
        className={cn(
          "w-full justify-start font-normal",
          !selected && "text-muted-foreground",
          className,
        )}
      >
        <CalendarDays />
        {selected ? formatDisplayDate(selected) : placeholder}
      </Button>

      {isOpen && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Choose date"
          onKeyDown={onPanelKeyDown}
          className="bg-popover text-popover-foreground absolute left-0 top-full z-50 mt-2 w-72 rounded-md border p-3 shadow-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => shiftView(-1)}
            >
              <ChevronLeft />
            </Button>
            <div aria-live="polite" className="text-sm font-medium">
              {formatMonthLabel(view)}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => shiftView(1)}
            >
              <ChevronRight />
            </Button>
          </div>

          <div
            aria-hidden="true"
            className="text-muted-foreground grid grid-cols-7 gap-1 text-center text-xs"
          >
            {WEEKDAY_LABELS.map((label) => (
              <div key={label}>{label}</div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((day) => {
              const isSelected = selected !== undefined && isSameDate(day, selected)
              const isToday = isSameDate(day, todayDate)
              const isOutside = !isSameMonth(toYearMonth(day), view)
              return (
                <Button
                  key={formatIsoDate(day)}
                  type="button"
                  data-day
                  variant={isSelected ? "default" : "ghost"}
                  size="icon-sm"
                  tabIndex={isSameDate(day, focused) ? 0 : -1}
                  disabled={!isDateInBounds(day, minDate, maxDate)}
                  aria-label={formatDisplayDate(day)}
                  aria-pressed={isSelected}
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => commit(day)}
                  className={cn(
                    "font-normal",
                    isOutside && !isSelected && "text-muted-foreground",
                    isToday && !isSelected && "border-input border",
                  )}
                >
                  {day.day}
                </Button>
              )
            })}
          </div>

          <div className="mt-3 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!isDateInBounds(todayDate, minDate, maxDate)}
              onClick={() => commit(todayDate)}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!selected}
              onClick={() => commit(undefined)}
            >
              Clear
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export { DatePicker }
