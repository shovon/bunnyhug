// Small, dependency-free date helpers used by the Calendar / DatePicker
// components. All helpers operate on local time and treat dates as calendar
// days (the time-of-day portion is ignored).

export type WeekStartsOn = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** Returns a new Date at local midnight of the given date. */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

export function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount)
}

/**
 * Adds months, clamping the day so that e.g. Jan 31 + 1 month = Feb 28/29
 * instead of overflowing into March.
 */
export function addMonths(date: Date, amount: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + amount, 1)
  const day = Math.min(
    date.getDate(),
    daysInMonth(target.getFullYear(), target.getMonth()),
  )
  return new Date(target.getFullYear(), target.getMonth(), day)
}

export function isSameDay(a?: Date | null, b?: Date | null): boolean {
  if (!a || !b) return false
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

/** Compares calendar days: negative if a < b, 0 if same day, positive if a > b. */
export function compareDays(a: Date, b: Date): number {
  return startOfDay(a).getTime() - startOfDay(b).getTime()
}

export function startOfWeek(date: Date, weekStartsOn: WeekStartsOn = 0): Date {
  const diff = (date.getDay() - weekStartsOn + 7) % 7
  return addDays(date, -diff)
}

/**
 * Returns the days to render for a month view: always 6 full weeks (42 days)
 * so the grid height does not jump between months.
 */
export function getMonthGrid(
  month: Date,
  weekStartsOn: WeekStartsOn = 0,
): Date[] {
  const first = startOfWeek(startOfMonth(month), weekStartsOn)
  return Array.from({ length: 42 }, (_, i) => addDays(first, i))
}

/** Formats a date as an ISO calendar date (YYYY-MM-DD) in local time. */
export function toISODate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/**
 * Parses a YYYY-MM-DD string into a local Date. Returns undefined for
 * malformed or impossible dates (e.g. 2024-02-30).
 */
export function parseISODate(value?: string | null): Date | undefined {
  if (!value) return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const [, y, m, d] = match.map(Number)
  const date = new Date(y, m - 1, d)
  if (
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  ) {
    return undefined
  }
  return date
}

/** Short weekday labels ordered according to weekStartsOn. */
export function getWeekdayLabels(
  locale?: string,
  weekStartsOn: WeekStartsOn = 0,
  format: "narrow" | "short" | "long" = "short",
): string[] {
  const formatter = new Intl.DateTimeFormat(locale, { weekday: format })
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) =>
    formatter.format(new Date(2023, 0, 1 + ((i + weekStartsOn) % 7))),
  )
}

export function formatDate(
  date: Date,
  locale?: string,
  options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
  },
): string {
  return new Intl.DateTimeFormat(locale, options).format(date)
}

/** Returns the date clamped to the optional [min, max] range. */
export function clampDate(date: Date, min?: Date, max?: Date): Date {
  if (min && compareDays(date, min) < 0) return startOfDay(min)
  if (max && compareDays(date, max) > 0) return startOfDay(max)
  return date
}
