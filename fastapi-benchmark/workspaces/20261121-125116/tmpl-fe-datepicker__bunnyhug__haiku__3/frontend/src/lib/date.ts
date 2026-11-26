// Pure calendar helpers. No I/O, no framework imports, no path aliases,
// so they can be unit-tested directly and reused by any component.

export const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function addMonths(date: Date, months: number): Date {
  // Anchored to the 1st so that e.g. Jan 31 + 1 month does not overflow into March.
  return new Date(date.getFullYear(), date.getMonth() + months, 1)
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** Compares two dates by calendar day, ignoring time. Returns <0, 0, or >0. */
export function compareDays(a: Date, b: Date): number {
  return startOfDay(a).getTime() - startOfDay(b).getTime()
}

export function isSameDay(a: Date, b: Date): boolean {
  return compareDays(a, b) === 0
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

/** Inclusive on both ends; an absent bound is unbounded. */
export function isDayInRange(date: Date, min?: Date, max?: Date): boolean {
  if (min && compareDays(date, min) < 0) return false
  if (max && compareDays(date, max) > 0) return false
  return true
}

/**
 * Six weeks (42 days) of Sunday-first rows covering the month of `viewMonth`.
 * Always six rows so the calendar height does not jump between months.
 */
export function getMonthGrid(viewMonth: Date): Date[][] {
  const first = startOfMonth(viewMonth)
  const gridStart = addDays(first, -first.getDay())
  const weeks: Date[][] = []
  for (let week = 0; week < 6; week++) {
    const row: Date[] = []
    for (let day = 0; day < 7; day++) {
      row.push(addDays(gridStart, week * 7 + day))
    }
    weeks.push(row)
  }
  return weeks
}

export function formatDate(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date)
}

export function formatMonthYear(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
  }).format(date)
}
