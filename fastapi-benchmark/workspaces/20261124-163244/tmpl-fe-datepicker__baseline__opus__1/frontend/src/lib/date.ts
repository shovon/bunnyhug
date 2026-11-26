// Small, dependency-free helpers for working with calendar dates.
// All helpers operate in local time and treat dates as "date only"
// (time-of-day is discarded).

export type WeekStart = 0 | 1 | 2 | 3 | 4 | 5 | 6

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

/** Adds months, clamping the day so Jan 31 + 1 month → Feb 28/29. */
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

/** Negative if a < b, 0 if same day, positive if a > b. */
export function compareDays(a: Date, b: Date): number {
  return startOfDay(a).getTime() - startOfDay(b).getTime()
}

export function clampDate(date: Date, min?: Date, max?: Date): Date {
  if (min && compareDays(date, min) < 0) return startOfDay(min)
  if (max && compareDays(date, max) > 0) return startOfDay(max)
  return date
}

export function startOfWeek(date: Date, weekStartsOn: WeekStart = 0): Date {
  const diff = (date.getDay() - weekStartsOn + 7) % 7
  return addDays(date, -diff)
}

/** Returns 6 weeks × 7 days covering the month containing `month`. */
export function getCalendarWeeks(
  month: Date,
  weekStartsOn: WeekStart = 0,
): Date[][] {
  const first = startOfWeek(startOfMonth(month), weekStartsOn)
  return Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)),
  )
}

const pad = (n: number, len = 2) => String(n).padStart(len, "0")

/** Formats a date as `YYYY-MM-DD` (local time) — the format FastAPI expects for `date` fields. */
export function toISODate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Parses a `YYYY-MM-DD` string as a local date. Returns undefined if invalid. */
export function parseISODate(value?: string | null): Date | undefined {
  if (!value) return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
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
