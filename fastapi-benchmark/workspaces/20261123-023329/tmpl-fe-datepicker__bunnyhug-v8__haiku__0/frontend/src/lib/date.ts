// Pure date helpers. No I/O, no domain knowledge.
// Days are compared at local-calendar granularity; time of day is ignored.

export type DateBounds = {
  min?: Date
  max?: Date
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** A day is disabled when it falls outside the inclusive [min, max] range. */
export function isDateDisabled(date: Date, { min, max }: DateBounds = {}): boolean {
  const day = startOfDay(date).getTime()
  if (min !== undefined && day < startOfDay(min).getTime()) return true
  if (max !== undefined && day > startOfDay(max).getTime()) return true
  return false
}

/**
 * Six weeks (42 days), Sunday-first, starting on the Sunday on or before the
 * 1st of the month. Includes spill-over days from neighbouring months so the
 * grid is always rectangular.
 */
export function buildMonthGrid(year: number, month: number): Date[] {
  const leadingDays = new Date(year, month, 1).getDay()
  return Array.from(
    { length: 42 },
    (_, i) => new Date(year, month, 1 - leadingDays + i)
  )
}

/** Formats as YYYY-MM-DD (the form-value wire format). */
export function formatISODate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** Parses YYYY-MM-DD. Returns undefined for malformed or non-existent dates (e.g. 2026-02-31). */
export function parseISODate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return undefined
  }
  return date
}
