import { CalendarIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { buildDisabledMatchers, formatDate } from "@/lib/date"
import { cn } from "@/lib/utils"

export interface DatePickerProps {
  id?: string
  /** Selected day. `undefined` means nothing is selected. */
  value?: Date
  /** Called with the newly selected day, or `undefined` if the selection was cleared. */
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  /** Earliest selectable day (inclusive). */
  minDate?: Date
  /** Latest selectable day (inclusive). */
  maxDate?: Date
  className?: string
  "aria-invalid"?: boolean
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  minDate,
  maxDate,
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const label = formatDate(value)
  const disabledMatchers = buildDisabledMatchers({ min: minDate, max: maxDate })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={ariaInvalid}
          className={cn(
            "w-[240px] justify-start text-left font-normal",
            !label && "text-muted-foreground",
            className
          )}
        >
          <CalendarIcon />
          {label ?? placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value}
          defaultMonth={value ?? minDate ?? maxDate}
          disabled={disabledMatchers.length > 0 ? disabledMatchers : undefined}
          onSelect={(date) => {
            onChange?.(date)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
