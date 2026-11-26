// Pure calendar helpers. No I/O, no React, no domain knowledge.
// All dates are local-midnight `Date` values; time-of-day is ignored.

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6 // 0 = Sunday

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function compareDays(a: Date, b: Date): number {
  return startOfDay(a).getTime() - startOfDay(b).getTime()
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** Adds months, clamping the day to the last day of the target month (Jan 31 + 1 = Feb 28/29). */
export function addMonths(date: Date, months: number): Date {
  const targetFirst = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = daysInMonth(targetFirst.getFullYear(), targetFirst.getMonth())
  return new Date(
    targetFirst.getFullYear(),
    targetFirst.getMonth(),
    Math.min(date.getDate(), lastDay)
  )
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

export function isDateInRange(date: Date, min?: Date, max?: Date): boolean {
  if (min && compareDays(date, min) < 0) return false
  if (max && compareDays(date, max) > 0) return false
  return true
}

/**
 * Returns a fixed 6x7 grid (42 cells) of days covering the given month,
 * starting on `weekStartsOn`. Cells outside the month are included so every
 * row is full.
 */
export function getCalendarGrid(
  year: number,
  month: number,
  weekStartsOn: Weekday = 0
): Date[] {
  const firstWeekday = new Date(year, month, 1).getDay()
  const offset = (firstWeekday - weekStartsOn + 7) % 7
  return Array.from(
    { length: 42 },
    (_, i) => new Date(year, month, 1 - offset + i)
  )
}

/** Formats as `YYYY-MM-DD` (the value format used by `<input type="date">` and APIs). */
export function formatISODate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Strictly parses `YYYY-MM-DD`. Returns undefined for malformed input and for
 * dates that don't exist (e.g. `2026-02-31`), rather than rolling them over.
 */
export function parseISODate(value: string): Date | undefined {
  const match = ISO_PATTERN.exec(value)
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

export function formatDisplayDate(
  date: Date,
  locale: string | string[] | undefined = undefined
): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date)
}

export function formatMonthYear(
  date: Date,
  locale: string | string[] | undefined = undefined
): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
  }).format(date)
}

export function formatLongDate(
  date: Date,
  locale: string | string[] | undefined = undefined
): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date)
}

/** Narrow weekday labels ordered starting from `weekStartsOn`. */
export function getWeekdayLabels(
  weekStartsOn: Weekday = 0,
  locale: string | string[] | undefined = undefined
): string[] {
  // 2024-01-07 was a Sunday.
  const sunday = new Date(2024, 0, 7)
  return Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(
      addDays(sunday, (weekStartsOn + i) % 7)
    )
  )
}
