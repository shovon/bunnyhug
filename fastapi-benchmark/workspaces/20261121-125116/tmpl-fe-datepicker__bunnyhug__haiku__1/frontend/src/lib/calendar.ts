// Pure calendar helpers. No React, no DOM, no I/O: everything here is
// deterministic given its inputs, so it can be tested in isolation.

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type CalendarCell = {
  date: Date
  inMonth: boolean
}

export type DateRange = {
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

/** Negative if a is before b, positive if after, zero if the same calendar day. */
export function compareDays(a: Date, b: Date): number {
  return startOfDay(a).getTime() - startOfDay(b).getTime()
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/** Adds months, clamping the day so that Jan 31 + 1 month is Feb 28/29. */
export function addMonths(date: Date, months: number): Date {
  const first = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const day = Math.min(
    date.getDate(),
    daysInMonth(first.getFullYear(), first.getMonth())
  )
  return new Date(first.getFullYear(), first.getMonth(), day)
}

export function isDateDisabled(date: Date, { min, max }: DateRange = {}): boolean {
  if (min && compareDays(date, min) < 0) return true
  if (max && compareDays(date, max) > 0) return true
  return false
}

/**
 * Returns a fixed 6x7 grid (42 cells) covering the given month, so the
 * layout height never changes between months. Cells outside the month are
 * flagged with `inMonth: false`.
 */
export function getMonthGrid(
  year: number,
  month: number,
  weekStartsOn: Weekday = 0
): CalendarCell[][] {
  const firstWeekday = new Date(year, month, 1).getDay()
  const leading = (firstWeekday - weekStartsOn + 7) % 7
  const gridStart = new Date(year, month, 1 - leading)

  const rows: CalendarCell[][] = []
  for (let week = 0; week < 6; week++) {
    const row: CalendarCell[] = []
    for (let day = 0; day < 7; day++) {
      const date = addDays(gridStart, week * 7 + day)
      row.push({ date, inMonth: date.getMonth() === month })
    }
    rows.push(row)
  }
  return rows
}

/** Maps a keyboard key to the date it should move focus to, if any. */
export function moveFocusDate(date: Date, key: string): Date | undefined {
  switch (key) {
    case "ArrowLeft":
      return addDays(date, -1)
    case "ArrowRight":
      return addDays(date, 1)
    case "ArrowUp":
      return addDays(date, -7)
    case "ArrowDown":
      return addDays(date, 7)
    case "PageUp":
      return addMonths(date, -1)
    case "PageDown":
      return addMonths(date, 1)
    default:
      return undefined
  }
}

/** Locale-aware display helpers. `locale` undefined means the browser default. */
export function formatDate(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date)
}

export function formatLongDate(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date)
}

export function formatMonthYear(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
  }).format(date)
}

/** Column headers, in the order implied by `weekStartsOn`. */
export function getWeekdayLabels(weekStartsOn: Weekday = 0, locale?: string): string[] {
  // 2024-01-07 was a Sunday, so offsetting from it yields weekday N for offset N.
  const sunday = new Date(2024, 0, 7)
  const formatter = new Intl.DateTimeFormat(locale, { weekday: "short" })
  return Array.from({ length: 7 }, (_, i) =>
    formatter.format(addDays(sunday, (weekStartsOn + i) % 7))
  )
}

/** Calendar date as YYYY-MM-DD in local time (not UTC), suitable for data attributes and API payloads. */
export function toISODate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}
