/** Pure date rules for the DatePicker. Values are ISO calendar dates: "YYYY-MM-DD". */

export type IsoDate = string & { readonly __brand: "IsoDate" }

const pad = (n: number, width: number) => String(n).padStart(width, "0")

export function formatIsoDate(d: Date): IsoDate {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}` as IsoDate
}

/** Parses "YYYY-MM-DD" as a local date; null if malformed or not a real day. */
export function parseIsoDate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(y, mo - 1, d)
  date.setFullYear(y) // years < 100 are otherwise mapped to 19xx
  return date.getFullYear() === y &&
    date.getMonth() === mo - 1 &&
    date.getDate() === d
    ? date
    : null
}

/** 6 weeks (42 days) starting on Sunday, covering the given month. */
export function monthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1)
  const start = new Date(year, month, 1 - first.getDay())
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  )
}

/** Whether `d` is allowed given optional inclusive ISO bounds. */
export function isSelectable(d: Date, min?: IsoDate, max?: IsoDate): boolean {
  const iso = formatIsoDate(d)
  return (min === undefined || iso >= min) && (max === undefined || iso <= max)
}

/** Month navigation: returns the normalized {year, month} after moving `delta` months. */
export function shiftMonth(year: number, month: number, delta: number) {
  const d = new Date(year, month + delta, 1)
  return { year: d.getFullYear(), month: d.getMonth() }
}
