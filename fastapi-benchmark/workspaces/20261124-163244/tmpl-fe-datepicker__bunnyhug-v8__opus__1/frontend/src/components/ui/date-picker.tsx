import * as React from "react"
import { CalendarIcon } from "lucide-react"
import type { Matcher } from "react-day-picker"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

const defaultFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long" })

type DatePickerProps = Omit<
  React.ComponentProps<typeof Button>,
  "value" | "onChange" | "children"
> & {
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  /** Days that cannot be selected, e.g. `{ before: new Date() }`. */
  disabledDays?: Matcher | Matcher[]
  formatDate?: (date: Date) => string
}

/**
 * Single-date picker. Controlled via `value`/`onChange`; remaining props go to
 * the trigger button, so it works inside `<FormControl>` (id, aria-*).
 */
function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabledDays,
  formatDate = (d) => defaultFormat.format(d),
  className,
  ...triggerProps
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          data-slot="date-picker-trigger"
          data-empty={value === undefined}
          className={cn(
            "w-full justify-start text-left font-normal data-[empty=true]:text-muted-foreground",
            className
          )}
          {...triggerProps}
        >
          <CalendarIcon />
          {value ? formatDate(value) : <span>{placeholder}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value}
          defaultMonth={value}
          disabled={disabledDays}
          onSelect={(date) => {
            onChange?.(date)
            setOpen(false)
          }}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  )
}

export { DatePicker }
export type { DatePickerProps }
