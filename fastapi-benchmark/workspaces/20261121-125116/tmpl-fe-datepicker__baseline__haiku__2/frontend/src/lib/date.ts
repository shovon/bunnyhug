/**
 * Pure, dependency-free calendar helpers used by the DatePicker component.
 * All dates are handled in the local time zone and normalised to midnight.
 */

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Returns the first day of the month containing `date`, shifted by `months`. */
export function shiftMonth(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1)
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function isBeforeDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() < startOfDay(b).getTime()
}

export function isAfterDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() > startOfDay(b).getTime()
}

export function isDateDisabled(date: Date, min?: Date, max?: Date): boolean {
  if (min && isBeforeDay(date, min)) return true
  if (max && isAfterDay(date, max)) return true
  return false
}

/**
 * Returns a fixed 6x7 (42 cell) grid of days covering the given month, starting
 * on `weekStartsOn` (0 = Sunday, 1 = Monday, ...). Leading and trailing cells
 * belong to the adjacent months so the grid always has the same shape.
 */
export function getMonthGrid(
  year: number,
  month: number,
  weekStartsOn: number = 0
): Date[] {
  const firstOfMonth = new Date(year, month, 1)
  const offset = (firstOfMonth.getDay() - weekStartsOn + 7) % 7
  const gridStart = new Date(year, month, 1 - offset)
  return Array.from(
    { length: 42 },
    (_, i) =>
      new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i
      )
  )
}

/** Formats a date as `YYYY-MM-DD` (local time). */
export function toISODate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/**
 * Parses a `YYYY-MM-DD` string into a local Date. Returns `undefined` for
 * malformed input or dates that do not exist (e.g. 2026-02-31).
 */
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

/** Human-readable, locale-aware date label, e.g. "Nov 21, 2026". */
export function formatDisplayDate(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date)
}
