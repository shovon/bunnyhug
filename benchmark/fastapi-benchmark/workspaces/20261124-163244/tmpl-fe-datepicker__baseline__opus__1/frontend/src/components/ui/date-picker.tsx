import * as React from "react"
import { CalendarIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar, type CalendarProps } from "@/components/ui/calendar"
import { startOfDay, toISODate } from "@/lib/date"
import { cn } from "@/lib/utils"

export interface DatePickerProps
  extends Pick<
    CalendarProps,
    "minDate" | "maxDate" | "isDateDisabled" | "weekStartsOn" | "locale"
  > {
  /** Selected date (controlled). */
  value?: Date
  /** Called with the new date, or `undefined` when cleared. */
  onChange?: (date: Date | undefined) => void
  /** Called when the picker loses focus/closes — handy for react-hook-form's `field.onBlur`. */
  onBlur?: () => void
  placeholder?: string
  disabled?: boolean
  /** Show a "Clear" action in the popover. Defaults to true. */
  clearable?: boolean
  /** Custom display formatter for the trigger label. */
  formatDate?: (date: Date) => string
  /** When set, renders a hidden input with the value as `YYYY-MM-DD` for native form submission. */
  name?: string
  id?: string
  className?: string
  "aria-invalid"?: React.AriaAttributes["aria-invalid"]
  "aria-describedby"?: string
  "aria-label"?: string
  "data-testid"?: string
}

function DatePicker({
  value,
  onChange,
  onBlur,
  placeholder = "Pick a date",
  disabled = false,
  clearable = true,
  formatDate,
  name,
  id,
  className,
  minDate,
  maxDate,
  isDateDisabled,
  weekStartsOn,
  locale,
  ...ariaProps
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const popoverId = React.useId()

  const label = React.useMemo(() => {
    if (!value) return undefined
    if (formatDate) return formatDate(value)
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
      value,
    )
  }, [value, formatDate, locale])

  const close = React.useCallback(
    (restoreFocus: boolean) => {
      setOpen(false)
      if (restoreFocus) triggerRef.current?.focus()
      onBlur?.()
    },
    [onBlur],
  )

  // Close when clicking outside the picker or pressing Escape.
  React.useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        close(false)
      }
    }
    // Listen on `window` in the capture phase so this runs before Radix's
    // document-level Escape handler, keeping an enclosing Dialog open.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (!containerRef.current?.contains(event.target as Node)) return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
    document.addEventListener("pointerdown", handlePointerDown)
    window.addEventListener("keydown", handleKeyDown, true)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      window.removeEventListener("keydown", handleKeyDown, true)
    }
  }, [open, close])

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null
    if (next && containerRef.current?.contains(next)) return
    if (open) {
      // Only close on real focus moves (e.g. Tab); pointer clicks outside are
      // handled by the pointerdown listener above.
      if (next) close(false)
    } else {
      onBlur?.()
    }
  }

  const handleSelect = (date: Date) => {
    onChange?.(startOfDay(date))
    close(true)
  }

  return (
    <div
      ref={containerRef}
      data-slot="date-picker"
      className={cn("relative w-full", className)}
      onBlur={handleBlur}
    >
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        data-empty={!value || undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        className="data-[empty=true]:text-muted-foreground w-full justify-start text-left font-normal"
        {...ariaProps}
      >
        <CalendarIcon />
        <span className="truncate">{label ?? placeholder}</span>
      </Button>
      {name && (
        <input type="hidden" name={name} value={value ? toISODate(value) : ""} />
      )}
      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-modal="false"
          aria-label="Choose date"
          className="bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 absolute top-full left-0 z-50 mt-1 w-auto rounded-md border shadow-md outline-none"
        >
          <Calendar
            selected={value}
            onSelect={handleSelect}
            minDate={minDate}
            maxDate={maxDate}
            isDateDisabled={isDateDisabled}
            weekStartsOn={weekStartsOn}
            locale={locale}
            autoFocus
          />
          {clearable && (
            <div className="flex justify-end gap-2 border-t p-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!value}
                onClick={() => {
                  onChange?.(undefined)
                  close(true)
                }}
              >
                Clear
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export { DatePicker }
