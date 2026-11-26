// Pure calendar rules for the DatePicker slice. No React, no DOM, no I/O.
// Dates are plain { year, month (1-12), day } values so that no timezone
// conversion happens anywhere in the rules.

export type CalendarDate = {
  readonly year: number
  readonly month: number
  readonly day: number
}

export type YearMonth = {
  readonly year: number
  readonly month: number
}

export type GridCell = {
  readonly date: CalendarDate
  readonly inMonth: boolean
}

export type DateRange = {
  readonly min?: CalendarDate
  readonly max?: CalendarDate
}

export const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

// Day 0 of the following month (Date.UTC months are 0-based, ours are 1-based,
// so passing our `month` directly means "the month after") is the last day of ours.
export function daysInMonth({ year, month }: YearMonth): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function isValidDate(date: CalendarDate): boolean {
  return (
    Number.isInteger(date.year) &&
    date.month >= 1 &&
    date.month <= 12 &&
    date.day >= 1 &&
    date.day <= daysInMonth(date)
  )
}

// The one parser for ISO "YYYY-MM-DD" strings. Anything else yields null.
export function parseIsoDate(text: string): CalendarDate | null {
  const match = ISO_PATTERN.exec(text)
  if (!match) return null
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
  return isValidDate(date) ? date : null
}

export function formatIsoDate(date: CalendarDate): string {
  return [
    String(date.year).padStart(4, "0"),
    String(date.month).padStart(2, "0"),
    String(date.day).padStart(2, "0"),
  ].join("-")
}

export function formatDisplayDate(date: CalendarDate): string {
  return `${MONTH_NAMES[date.month - 1].slice(0, 3)} ${date.day}, ${date.year}`
}

export function formatLongDate(date: CalendarDate): string {
  return `${MONTH_NAMES[date.month - 1]} ${date.day}, ${date.year}`
}

export function formatMonthYear({ year, month }: YearMonth): string {
  return `${MONTH_NAMES[month - 1]} ${year}`
}

// Converts a JS Date to the calendar's local-date value. Only called from
// event handlers, so "today" is read at interaction time.
export function fromJsDate(date: Date): CalendarDate {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }
}

export function compareDates(a: CalendarDate, b: CalendarDate): number {
  return a.year - b.year || a.month - b.month || a.day - b.day
}

export function toRange(min?: string, max?: string): DateRange {
  return {
    min: parseIsoDate(min ?? "") ?? undefined,
    max: parseIsoDate(max ?? "") ?? undefined,
  }
}

export function isWithinRange(date: CalendarDate, range: DateRange): boolean {
  return (
    (range.min === undefined || compareDates(date, range.min) >= 0) &&
    (range.max === undefined || compareDates(date, range.max) <= 0)
  )
}

export function clampToRange(date: CalendarDate, range: DateRange): CalendarDate {
  if (range.min !== undefined && compareDates(date, range.min) < 0) return range.min
  if (range.max !== undefined && compareDates(date, range.max) > 0) return range.max
  return date
}

export function addDays(date: CalendarDate, count: number): CalendarDate {
  // Date.UTC normalises overflowing days and months, so this handles every boundary.
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + count))
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

export function addMonths({ year, month }: YearMonth, count: number): YearMonth {
  const index = year * 12 + (month - 1) + count
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 }
}

// Moves by whole months, keeping the day number where the target month allows it.
export function shiftMonth(date: CalendarDate, count: number): CalendarDate {
  const target = addMonths(date, count)
  return { ...target, day: Math.min(date.day, daysInMonth(target)) }
}

// Keyboard navigation rule for the grid. Returns null for keys it does not own.
export function shiftByKey(date: CalendarDate, key: string): CalendarDate | null {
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
      return shiftMonth(date, -1)
    case "PageDown":
      return shiftMonth(date, 1)
    default:
      return null
  }
}

// Six Sunday-first weeks, always 42 cells, so the panel height never jumps.
export function buildMonthGrid(view: YearMonth): GridCell[] {
  const firstWeekday = new Date(Date.UTC(view.year, view.month - 1, 1)).getUTCDay()
  const start = addDays({ ...view, day: 1 }, -firstWeekday)
  return Array.from({ length: 42 }, (_, index) => {
    const date = addDays(start, index)
    return { date, inMonth: date.year === view.year && date.month === view.month }
  })
}
