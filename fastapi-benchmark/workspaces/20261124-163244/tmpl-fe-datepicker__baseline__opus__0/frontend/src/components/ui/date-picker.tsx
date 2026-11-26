import { CalendarIcon, XIcon } from "lucide-react"
import * as React from "react"

import { Calendar, type WeekDay } from "@/components/ui/calendar"
import { cn } from "@/lib/utils"

type DatePickerProps = Omit<
  React.ComponentProps<"button">,
  "value" | "defaultValue" | "onChange" | "type"
> & {
  /** Selected date (controlled). */
  value?: Date | null
  /** Called with the new date, or `undefined` when cleared. */
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  /** Earliest selectable day (inclusive). */
  minDate?: Date
  /** Latest selectable day (inclusive). */
  maxDate?: Date
  isDateDisabled?: (date: Date) => boolean
  weekStartsOn?: WeekDay
  /** BCP 47 locale for formatting. Defaults to the browser locale. */
  locale?: string
  /** Options passed to Intl.DateTimeFormat for the trigger label. */
  formatOptions?: Intl.DateTimeFormatOptions
  /** Show a button to clear the selected date. */
  clearable?: boolean
  /** Class name applied to the outer wrapper. */
  wrapperClassName?: string
}

/**
 * A button that opens a calendar popover for picking a single date.
 *
 * Forwards standard button props (id, aria-*, onBlur, name, ...) to the trigger
 * so it can be used directly inside `<FormControl>` with react-hook-form.
 */
function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  minDate,
  maxDate,
  isDateDisabled,
  weekStartsOn,
  locale,
  formatOptions = { dateStyle: "medium" },
  clearable = false,
  disabled,
  className,
  wrapperClassName,
  ref,
  ...props
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const popoverId = React.useId()

  React.useImperativeHandle(ref, () => triggerRef.current as HTMLButtonElement)

  const selected = value ?? undefined

  const label = React.useMemo(
    () =>
      selected
        ? new Intl.DateTimeFormat(locale, formatOptions).format(selected)
        : undefined,
    [selected, locale, formatOptions],
  )

  const close = React.useCallback((restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  // Close on outside click / focus leaving the picker.
  React.useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) close(false)
    }
    const handleFocusIn = (event: FocusEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) close(false)
    }
    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("focusin", handleFocusIn)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("focusin", handleFocusIn)
    }
  }, [open, close])

  React.useEffect(() => {
    if (disabled && open) setOpen(false)
  }, [disabled, open])

  const handleSelect = (date: Date) => {
    onChange?.(date)
    close(true)
  }

  return (
    <div
      ref={containerRef}
      data-slot="date-picker"
      className={cn("relative inline-flex w-full", wrapperClassName)}
    >
      <button
        {...props}
        ref={triggerRef}
        type="button"
        data-slot="date-picker-trigger"
        data-empty={!selected || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        disabled={disabled}
        className={cn(
          "border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 dark:hover:bg-input/50 flex h-9 w-full min-w-0 items-center gap-2 rounded-md border bg-transparent px-3 py-1 text-left text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 data-[empty]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
          clearable && selected && "pr-9",
          className,
        )}
        onClick={(event) => {
          props.onClick?.(event)
          if (!event.defaultPrevented) setOpen((o) => !o)
        }}
        onKeyDown={(event) => {
          props.onKeyDown?.(event)
          if (event.key === "ArrowDown" && !open && !event.defaultPrevented) {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        <CalendarIcon className="text-muted-foreground" />
        <span className="truncate">{label ?? placeholder}</span>
      </button>

      {clearable && selected && !disabled && (
        <button
          type="button"
          aria-label="Clear date"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm outline-none focus-visible:ring-[3px]"
          onClick={() => {
            onChange?.(undefined)
            close(true)
          }}
        >
          <XIcon className="size-4" />
        </button>
      )}

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-modal="false"
          aria-label="Choose date"
          data-slot="date-picker-content"
          className="bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 absolute top-full left-0 z-50 mt-1 rounded-md border shadow-md"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault()
              event.stopPropagation()
              close(true)
            }
          }}
        >
          <Calendar
            selected={selected}
            onSelect={handleSelect}
            minDate={minDate}
            maxDate={maxDate}
            isDateDisabled={isDateDisabled}
            weekStartsOn={weekStartsOn}
            locale={locale}
            autoFocus
          />
        </div>
      )}
    </div>
  )
}

export type { DatePickerProps }
export { DatePicker }
