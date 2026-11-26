import type * as React from "react"

import { Input } from "@/components/ui/input"

/** Format a Date as a local-time "YYYY-MM-DD" string (the native date input format). */
function formatDate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** Parse "YYYY-MM-DD" into a local Date; returns undefined for empty or invalid input. */
function parseDate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(y, m - 1, d)
  const valid =
    date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
  return valid ? date : undefined
}

type DatePickerProps = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "value" | "defaultValue" | "onChange" | "min" | "max"
> & {
  value: Date | undefined
  onChange: (date: Date | undefined) => void
  min?: Date
  max?: Date
}

function DatePicker({ value, onChange, min, max, ...props }: DatePickerProps) {
  return (
    <Input
      {...props}
      type="date"
      data-slot="date-picker"
      value={value ? formatDate(value) : ""}
      min={min ? formatDate(min) : undefined}
      max={max ? formatDate(max) : undefined}
      onChange={(e) => onChange(parseDate(e.target.value))}
    />
  )
}

export { DatePicker, formatDate, parseDate }
