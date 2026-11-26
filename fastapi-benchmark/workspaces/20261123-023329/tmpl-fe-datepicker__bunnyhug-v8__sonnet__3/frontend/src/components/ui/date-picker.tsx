import * as React from "react"

import { Input } from "@/components/ui/input"

/** Calendar date in local time, as "YYYY-MM-DD" (the native date input format). */
export type IsoDate = string & { readonly __brand: "IsoDate" }

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** The single rule for what counts as a valid date string. */
export function parseIsoDate(raw: string): IsoDate | null {
  const m = ISO_DATE.exec(raw)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  const roundTrips =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
  return roundTrips ? (raw as IsoDate) : null
}

type DatePickerProps = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "value" | "defaultValue" | "onChange" | "min" | "max"
> & {
  value: IsoDate | null
  /** Called with a valid date, or null when the field is cleared/incomplete. */
  onChange: (value: IsoDate | null) => void
  min?: IsoDate
  max?: IsoDate
}

function DatePicker({ value, onChange, min, max, ...props }: DatePickerProps) {
  return (
    <Input
      {...props}
      type="date"
      data-slot="date-picker"
      value={value ?? ""}
      min={min}
      max={max}
      onChange={(e) => onChange(parseIsoDate(e.target.value))}
    />
  )
}

export { DatePicker }
