import * as React from "react"

import { Input } from "@/components/ui/input"

/** A calendar date as "YYYY-MM-DD". Only `parseIsoDate` produces it. */
export type IsoDate = string & { readonly __brand: "IsoDate" }

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Parses "YYYY-MM-DD"; rejects malformed strings and non-existent days (e.g. 2025-02-30). */
export function parseIsoDate(s: string): IsoDate | null {
  const m = ISO_DATE.exec(s)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  const valid =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
  return valid ? (s as IsoDate) : null
}

/** Converts a Date to its local-calendar IsoDate. */
export function toIsoDate(date: Date): IsoDate {
  const p = (n: number, w = 2) => String(n).padStart(w, "0")
  return `${p(date.getFullYear(), 4)}-${p(date.getMonth() + 1)}-${p(date.getDate())}` as IsoDate
}

type DatePickerProps = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "value" | "defaultValue" | "onChange" | "min" | "max"
> & {
  value: IsoDate | null
  /** Called with a valid date, or null when the field is cleared or incomplete. */
  onChange: (value: IsoDate | null) => void
  min?: IsoDate
  max?: IsoDate
}

function DatePicker({ value, onChange, min, max, ...props }: DatePickerProps) {
  return (
    <Input
      {...props}
      type="date"
      value={value ?? ""}
      min={min}
      max={max}
      onChange={(e) => onChange(parseIsoDate(e.target.value))}
    />
  )
}

export { DatePicker }
