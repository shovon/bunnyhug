import * as React from "react"

import { Input } from "@/components/ui/input"
import { fromInputValue, toInputValue } from "@/lib/date"

type DatePickerProps = Omit<
  React.ComponentProps<"input">,
  "type" | "value" | "defaultValue" | "onChange" | "min" | "max"
> & {
  value?: Date | null
  onChange?: (date: Date | undefined) => void
  min?: Date
  max?: Date
}

// Native date input: the browser owns the calendar UI, so no extra dependency.
// Works with react-hook-form: <DatePicker {...field} /> inside <FormControl>.
function DatePicker({ value, onChange, min, max, ...props }: DatePickerProps) {
  return (
    <Input
      type="date"
      value={toInputValue(value)}
      min={min ? toInputValue(min) : undefined}
      max={max ? toInputValue(max) : undefined}
      onChange={(e) => onChange?.(fromInputValue(e.target.value))}
      {...props}
    />
  )
}

export { DatePicker }
