// Pure calendar helpers. Dates are plain ISO strings ("YYYY-MM-DD") so there
// is no timezone ambiguity. No I/O, no framework dependencies.

export type CalendarDay = {
  iso: string
  day: number
  inMonth: boolean
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0")

export function toIso(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`
}

/** Parses "YYYY-MM-DD"; returns null unless it is a real calendar date. */
export function parseIso(
  value: string
): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12) return null
  if (day < 1 || day > daysInMonth(year, month)) return null
  return { year, month, day }
}

/** `month` is 1-12. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Shifts a (year, month) pair by `delta` months; `month` is 1-12. */
export function addMonths(
  year: number,
  month: number,
  delta: number
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 }
}

/**
 * Weeks (rows of 7) covering the month. Weeks start on `weekStart`
 * (0 = Sunday). Leading/trailing days from adjacent months are flagged.
 */
export function monthGrid(
  year: number,
  month: number,
  weekStart = 0
): CalendarDay[][] {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const lead = (firstWeekday - weekStart + 7) % 7
  const total = Math.ceil((lead + daysInMonth(year, month)) / 7) * 7
  const days: CalendarDay[] = []
  for (let i = 0; i < total; i++) {
    const d = new Date(Date.UTC(year, month - 1, 1 - lead + i))
    days.push({
      iso: toIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === month - 1,
    })
  }
  const weeks: CalendarDay[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  return weeks
}

/** ISO strings compare lexicographically; either bound may be omitted. */
export function isWithin(iso: string, min?: string, max?: string): boolean {
  return (!min || iso >= min) && (!max || iso <= max)
}
