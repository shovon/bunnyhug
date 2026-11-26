// Pure calendar rules for the DatePicker. No React, no DOM.
// All dates are local-calendar days; the time of day is ignored.

export type DateBounds = { min?: Date; max?: Date }

export type CalendarDay = { date: Date; inMonth: boolean }

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

// Moves by whole months, clamping the day so Jan 31 + 1 month is Feb 28/29.
export function addMonths(d: Date, n: number): Date {
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return new Date(
    first.getFullYear(),
    first.getMonth(),
    Math.min(d.getDate(), lastDay)
  )
}

// Rule: a day is selectable unless it falls outside the inclusive [min, max] range.
export function isDisabledDate(date: Date, { min, max }: DateBounds): boolean {
  const day = startOfDay(date)
  if (min && day < startOfDay(min)) return true
  if (max && day > startOfDay(max)) return true
  return false
}

// Always six Sunday-first weeks, so the grid height never jumps between months.
export function buildMonthGrid(view: Date): CalendarDay[][] {
  const first = startOfMonth(view)
  const gridStart = new Date(
    first.getFullYear(),
    first.getMonth(),
    1 - first.getDay()
  )
  const weeks: CalendarDay[][] = []
  for (let w = 0; w < 6; w++) {
    const week: CalendarDay[] = []
    for (let i = 0; i < 7; i++) {
      const date = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + w * 7 + i
      )
      week.push({ date, inMonth: date.getMonth() === first.getMonth() })
    }
    weeks.push(week)
  }
  return weeks
}

// Serialization: strict YYYY-MM-DD, round-trips through parseISODate.
export function formatISODate(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, "0")
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

// Returns undefined for malformed input and for impossible dates such as 2026-02-30.
export function parseISODate(s: string): Date | undefined {
  const match = ISO_PATTERN.exec(s)
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const d = new Date(year, month, day)
  return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day
    ? d
    : undefined
}
