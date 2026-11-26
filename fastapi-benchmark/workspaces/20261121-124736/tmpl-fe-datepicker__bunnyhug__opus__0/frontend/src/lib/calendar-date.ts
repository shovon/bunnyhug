/**
 * Pure, timezone-free calendar date algebra.
 *
 * A `CalendarDate` is a plain civil date (no time, no zone). All arithmetic is
 * done through UTC so that DST transitions and the host timezone never leak in.
 * Nothing in this module performs I/O (including reading the clock).
 */

export type CalendarDate = {
  readonly year: number
  /** 1-12 */
  readonly month: number
  /** 1-31 */
  readonly day: number
}

/** 0 = Sunday … 6 = Saturday (matches `Date#getUTCDay`). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type DateRange = {
  readonly min?: CalendarDate
  readonly max?: CalendarDate
}

const toUtcMillis = (year: number, month: number, day: number): number => {
  // `Date.UTC` maps years 0-99 to 1900-1999; setUTCFullYear does not.
  const d = new Date(0)
  d.setUTCFullYear(year, month - 1, day)
  return d.getTime()
}

const fromUtc = (d: Date): CalendarDate => ({
  year: d.getUTCFullYear(),
  month: d.getUTCMonth() + 1,
  day: d.getUTCDate(),
})

/** Normalises overflowing fields (e.g. day 0, month 13) into a valid date. */
export const calendarDate = (
  year: number,
  month: number,
  day: number,
): CalendarDate => fromUtc(new Date(toUtcMillis(year, month, day)))

/** A `Date` at UTC midnight; format it with `timeZone: "UTC"`. */
export const toUtcDate = (d: CalendarDate): Date =>
  new Date(toUtcMillis(d.year, d.month, d.day))

/** Civil date of a `Date` as seen in the host's local timezone. */
export const fromLocalDate = (d: Date): CalendarDate => ({
  year: d.getFullYear(),
  month: d.getMonth() + 1,
  day: d.getDate(),
})

export const daysInMonth = (year: number, month: number): number =>
  calendarDate(year, month + 1, 0).day

export const addDays = (d: CalendarDate, n: number): CalendarDate =>
  calendarDate(d.year, d.month, d.day + n)

/** Adds months, clamping the day to the target month's length (Jan 31 + 1 → Feb 28/29). */
export const addMonths = (d: CalendarDate, n: number): CalendarDate => {
  const index = d.year * 12 + (d.month - 1) + n
  const year = Math.floor(index / 12)
  const month = index - year * 12 + 1
  return { year, month, day: Math.min(d.day, daysInMonth(year, month)) }
}

export const compare = (a: CalendarDate, b: CalendarDate): number =>
  a.year - b.year || a.month - b.month || a.day - b.day

export const isSameDay = (a: CalendarDate, b: CalendarDate): boolean =>
  compare(a, b) === 0

export const isSameMonth = (a: CalendarDate, b: CalendarDate): boolean =>
  a.year === b.year && a.month === b.month

export const dayOfWeek = (d: CalendarDate): Weekday =>
  toUtcDate(d).getUTCDay() as Weekday

export const startOfMonth = (d: CalendarDate): CalendarDate => ({
  year: d.year,
  month: d.month,
  day: 1,
})

export const startOfWeek = (
  d: CalendarDate,
  weekStartsOn: Weekday,
): CalendarDate => addDays(d, -((dayOfWeek(d) - weekStartsOn + 7) % 7))

export const endOfWeek = (d: CalendarDate, weekStartsOn: Weekday) =>
  addDays(startOfWeek(d, weekStartsOn), 6)

export const isWithinRange = (d: CalendarDate, range: DateRange): boolean =>
  (range.min === undefined || compare(d, range.min) >= 0) &&
  (range.max === undefined || compare(d, range.max) <= 0)

export const clampToRange = (
  d: CalendarDate,
  range: DateRange,
): CalendarDate => {
  if (range.min !== undefined && compare(d, range.min) < 0) return range.min
  if (range.max !== undefined && compare(d, range.max) > 0) return range.max
  return d
}

const chunk = <T>(xs: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / size) }, (_, i) =>
    xs.slice(i * size, i * size + size),
  )

/**
 * Six full weeks covering the month containing `d`. A fixed row count keeps the
 * calendar's height stable while paging between months.
 */
export const monthGrid = (
  d: CalendarDate,
  weekStartsOn: Weekday,
): CalendarDate[][] => {
  const first = startOfWeek(startOfMonth(d), weekStartsOn)
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i))
  return chunk(days, 7)
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Parses strict `YYYY-MM-DD`; anything else (including Feb 30) yields `undefined`. */
export const parseISODate = (s: unknown): CalendarDate | undefined => {
  if (typeof s !== "string") return undefined
  const match = ISO_DATE.exec(s)
  if (match === null) return undefined
  const [year, month, day] = match.slice(1).map(Number)
  if (month < 1 || month > 12) return undefined
  if (day < 1 || day > daysInMonth(year, month)) return undefined
  return { year, month, day }
}

const pad = (n: number, width: number) => String(n).padStart(width, "0")

export const formatISODate = (d: CalendarDate): string =>
  `${pad(d.year, 4)}-${pad(d.month, 2)}-${pad(d.day, 2)}`

/** Keyboard-agnostic navigation intents for moving a focused date. */
export type NavigationIntent =
  | "previousDay"
  | "nextDay"
  | "previousWeek"
  | "nextWeek"
  | "startOfWeek"
  | "endOfWeek"
  | "previousMonth"
  | "nextMonth"
  | "previousYear"
  | "nextYear"

export const navigate = (
  d: CalendarDate,
  intent: NavigationIntent,
  weekStartsOn: Weekday,
): CalendarDate => {
  switch (intent) {
    case "previousDay":
      return addDays(d, -1)
    case "nextDay":
      return addDays(d, 1)
    case "previousWeek":
      return addDays(d, -7)
    case "nextWeek":
      return addDays(d, 7)
    case "startOfWeek":
      return startOfWeek(d, weekStartsOn)
    case "endOfWeek":
      return endOfWeek(d, weekStartsOn)
    case "previousMonth":
      return addMonths(d, -1)
    case "nextMonth":
      return addMonths(d, 1)
    case "previousYear":
      return addMonths(d, -12)
    case "nextYear":
      return addMonths(d, 12)
  }
}
