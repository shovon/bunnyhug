import * as React from "react"

import { Input } from "@/components/ui/input"

type DatePickerProps = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "value" | "onChange"
> & {
  value?: Date
  onChange?: (date: Date | undefined) => void
}

// Local-time conversions: `new Date("YYYY-MM-DD")` parses as UTC and shifts a day in some zones.
const pad = (n: number) => String(n).padStart(2, "0")

const toInputValue = (date?: Date) =>
  date
    ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    : ""

const fromInputValue = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : undefined
}

function DatePicker({ value, onChange, ...props }: DatePickerProps) {
  return (
    <Input
      type="date"
      {...props}
      value={toInputValue(value)}
      onChange={(e) => onChange?.(fromInputValue(e.target.value))}
    />
  )
}

export { DatePicker }
