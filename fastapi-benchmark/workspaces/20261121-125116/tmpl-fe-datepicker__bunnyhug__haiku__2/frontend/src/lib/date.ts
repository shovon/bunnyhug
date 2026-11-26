/**
 * Pure calendar-date utilities. No React, no DOM, no clock access.
 *
 * A CalendarDate is a plain { year, month, day } record (month is 1-12).
 * It carries no time zone, so it can be compared, shifted and serialized
 * without drift. Arithmetic goes through UTC epoch days internally.
 */

export type CalendarDate = {
  readonly year: number
  readonly month: number
  readonly day: number
}

export type YearMonth = {
  readonly year: number
  readonly month: number
}

/** ISO 8601 calendar date, "YYYY-MM-DD". */
export type IsoDate = string

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const MS_PER_DAY = 86_400_000
const GRID_CELLS = 42 // 6 weeks, enough to cover any month

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

export function isValidCalendarDate(date: CalendarDate): boolean {
  return (
    Number.isInteger(date.year) &&
    Number.isInteger(date.month) &&
    Number.isInteger(date.day) &&
    date.month >= 1 &&
    date.month <= 12 &&
    date.day >= 1 &&
    date.day <= daysInMonth(date.year, date.month)
  )
}

/** Strict parse of "YYYY-MM-DD". Returns undefined for anything else. */
export function parseIsoDate(value: string | null | undefined): CalendarDate | undefined {
  if (typeof value !== "string") {
    return undefined
  }
  const match = ISO_DATE_PATTERN.exec(value)
  if (!match) {
    return undefined
  }
  const date = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  }
  return isValidCalendarDate(date) ? date : undefined
}

export function formatIsoDate(date: CalendarDate): IsoDate {
  const year = String(date.year).padStart(4, "0")
  const month = String(date.month).padStart(2, "0")
  const day = String(date.day).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function isSameDate(a: CalendarDate, b: CalendarDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day
}

export function toYearMonth(date: CalendarDate): YearMonth {
  return { year: date.year, month: date.month }
}

export function isSameMonth(a: YearMonth, b: YearMonth): boolean {
  return a.year === b.year && a.month === b.month
}

/** Days since 1970-01-01 (proleptic Gregorian). setUTCFullYear avoids the 0-99 year quirk of Date.UTC. */
function toEpochDay(date: CalendarDate): number {
  const time = new Date(0)
  time.setUTCFullYear(date.year, date.month - 1, date.day)
  return Math.round(time.getTime() / MS_PER_DAY)
}

function fromEpochDay(epochDay: number): CalendarDate {
  const time = new Date(epochDay * MS_PER_DAY)
  return {
    year: time.getUTCFullYear(),
    month: time.getUTCMonth() + 1,
    day: time.getUTCDate(),
  }
}

/** Negative when a is before b, zero when equal, positive when after. */
export function compareDates(a: CalendarDate, b: CalendarDate): number {
  return toEpochDay(a) - toEpochDay(b)
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return fromEpochDay(toEpochDay(date) + days)
}

/** Adds months, clamping the day to the target month's length (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(date: CalendarDate, months: number): CalendarDate {
  const index = date.year * 12 + (date.month - 1) + months
  const year = Math.floor(index / 12)
  const month = index - year * 12 + 1
  const day = Math.min(date.day, daysInMonth(year, month))
  return { year, month, day }
}

/** 0 = Sunday ... 6 = Saturday. 1970-01-01 was a Thursday. */
export function weekdayIndex(date: CalendarDate): number {
  return (((toEpochDay(date) + 4) % 7) + 7) % 7
}

/**
 * Six weeks of dates covering the given month, starting on `weekStartsOn`.
 * Includes leading and trailing days from adjacent months.
 */
export function buildMonthGrid(view: YearMonth, weekStartsOn: 0 | 1 = 0): CalendarDate[] {
  const firstOfMonth = { year: view.year, month: view.month, day: 1 }
  const offset = (weekdayIndex(firstOfMonth) - weekStartsOn + 7) % 7
  const start = addDays(firstOfMonth, -offset)
  return Array.from({ length: GRID_CELLS }, (_, index) => addDays(start, index))
}

/** Clamps a date into [min, max]. Missing bounds are unbounded. */
export function clampDate(
  date: CalendarDate,
  min?: CalendarDate,
  max?: CalendarDate,
): CalendarDate {
  if (min && compareDates(date, min) < 0) {
    return min
  }
  if (max && compareDates(date, max) > 0) {
    return max
  }
  return date
}

export function isDateInBounds(
  date: CalendarDate,
  min?: CalendarDate,
  max?: CalendarDate,
): boolean {
  return isSameDate(clampDate(date, min, max), date)
}

/** Reads the local calendar day of a Date. The Date is supplied by the caller, so this stays clock-free. */
export function calendarDateFromLocal(date: Date): CalendarDate {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  }
}

function toUtcDate(date: CalendarDate): Date {
  return new Date(toEpochDay(date) * MS_PER_DAY)
}

/** Locale-formatted date, e.g. "Nov 21, 2026". Formatted in UTC so it never shifts by a day. */
export function formatDisplayDate(date: CalendarDate, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(toUtcDate(date))
}

/** Locale-formatted month heading, e.g. "November 2026". */
export function formatMonthLabel(view: YearMonth, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(toUtcDate({ year: view.year, month: view.month, day: 1 }))
}
