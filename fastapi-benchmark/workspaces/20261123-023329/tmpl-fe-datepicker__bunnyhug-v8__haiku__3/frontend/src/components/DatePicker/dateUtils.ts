export type DateBounds = { min?: Date; max?: Date }

export type WeekStart = 0 | 1 // 0 = Sunday, 1 = Monday

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function addMonths(date: Date, count: number): Date {
  // Anchor on day 1 so month overflow (Jan 31 + 1 month) can't skip a month.
  return new Date(date.getFullYear(), date.getMonth() + count, 1)
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Rule: a day is selectable only when it falls inside [min, max] (inclusive, day precision). */
export function isDateDisabled(day: Date, { min, max }: DateBounds): boolean {
  const d = startOfDay(day)
  if (min && d < startOfDay(min)) return true
  if (max && d > startOfDay(max)) return true
  return false
}

/** Six full weeks (42 cells) starting on `weekStartsOn`, so the grid height never jumps. */
export function buildMonthGrid(
  year: number,
  month: number,
  weekStartsOn: WeekStart = 0
): Date[] {
  const firstWeekday = new Date(year, month, 1).getDay()
  const offset = (firstWeekday - weekStartsOn + 7) % 7
  return Array.from(
    { length: 42 },
    (_, i) => new Date(year, month, 1 - offset + i)
  )
}

/** Boundary parser: "YYYY-MM-DD" -> local Date, or null if it isn't a real calendar day. */
export function parseISODate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)
  const valid =
    date.getFullYear() === year &&
    date.getMonth() === month &&
    date.getDate() === day
  return valid ? date : null
}

export function formatISODate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function formatDisplayDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

export function formatMonthYear(date: Date): string {
  return date.toLocaleDateString(undefined, { year: "numeric", month: "long" })
}
