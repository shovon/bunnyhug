import * as React from "react"
import { CalendarIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar, type CalendarProps } from "@/components/ui/calendar"
import { formatDate } from "@/lib/date"
import { cn } from "@/lib/utils"

type DatePickerProps = Omit<
  React.ComponentProps<"button">,
  "value" | "defaultValue" | "onChange"
> & {
  /** Selected date (controlled). */
  value?: Date
  /** Called with the picked date, or undefined when cleared. */
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  /** Show a button to clear the current value. */
  clearable?: boolean
  /** Options passed to Intl.DateTimeFormat for the trigger label. */
  formatOptions?: Intl.DateTimeFormatOptions
  align?: "start" | "end"
  contentClassName?: string
} & Pick<
    CalendarProps,
    "minDate" | "maxDate" | "isDateDisabled" | "weekStartsOn" | "locale"
  >

/**
 * A button that opens a Calendar in a popover. Extra props (id, name,
 * aria-invalid, aria-describedby, …) are forwarded to the trigger button so it
 * works inside <FormControl> from `@/components/ui/form`.
 */
function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  clearable = false,
  formatOptions,
  align = "start",
  minDate,
  maxDate,
  isDateDisabled,
  weekStartsOn,
  locale,
  disabled,
  className,
  contentClassName,
  onClick,
  ...props
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const dialogId = React.useId()

  const close = React.useCallback((restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        close(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation()
        close()
      }
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open, close])

  React.useEffect(() => {
    if (disabled && open) setOpen(false)
  }, [disabled, open])

  const label = value ? formatDate(value, locale, formatOptions) : placeholder

  return (
    <div
      ref={containerRef}
      className="relative inline-flex w-full"
      onBlur={(event) => {
        // Close when keyboard focus leaves the picker entirely (e.g. Tab).
        const next = event.relatedTarget as Node | null
        if (open && next && !containerRef.current?.contains(next)) {
          setOpen(false)
        }
      }}
    >
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        data-slot="date-picker-trigger"
        data-empty={!value || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        disabled={disabled}
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented) setOpen((o) => !o)
        }}
        className={cn(
          "w-full justify-start text-left font-normal data-[empty]:text-muted-foreground",
          clearable && value && "pr-9",
          className,
        )}
        {...props}
      >
        <CalendarIcon />
        <span className="truncate">{label}</span>
      </Button>

      {clearable && value && !disabled && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Clear date"
          className="absolute top-1/2 right-0.5 size-7 -translate-y-1/2"
          onClick={() => {
            onChange?.(undefined)
            triggerRef.current?.focus()
          }}
        >
          <XIcon />
        </Button>
      )}

      {open && (
        <div
          id={dialogId}
          role="dialog"
          aria-label="Choose date"
          data-slot="date-picker-content"
          className={cn(
            "bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 absolute top-full z-50 mt-1 rounded-md border shadow-md",
            align === "start" ? "left-0" : "right-0",
            contentClassName,
          )}
        >
          <Calendar
            autoFocus
            className="bg-transparent"
            selected={value}
            onSelect={(date) => {
              onChange?.(date)
              close()
            }}
            minDate={minDate}
            maxDate={maxDate}
            isDateDisabled={isDateDisabled}
            weekStartsOn={weekStartsOn}
            locale={locale}
          />
        </div>
      )}
    </div>
  )
}

export { DatePicker }
export type { DatePickerProps }
