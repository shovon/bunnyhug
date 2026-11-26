// Pure, local-time date helpers used by the DatePicker component.
// Everything here works on local calendar days; time-of-day is discarded.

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

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

// Adds months, clamping the day to the last day of the target month
// (e.g. Jan 31 + 1 month => Feb 28/29).
export function addMonths(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0
  ).getDate()
  return new Date(
    target.getFullYear(),
    target.getMonth(),
    Math.min(date.getDate(), lastDay)
  )
}

// Returns a fixed 6x7 grid of days (Sunday-first) covering the month of `month`.
// Leading/trailing days belong to the adjacent months.
export function getCalendarDays(month: Date): Date[] {
  const first = startOfMonth(month)
  const start = addDays(first, -first.getDay())
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

export function isDateDisabled(date: Date, min?: Date, max?: Date): boolean {
  const day = startOfDay(date)
  if (min && day < startOfDay(min)) return true
  if (max && day > startOfDay(max)) return true
  return false
}

// Formats as YYYY-MM-DD (local), suitable for hidden form inputs.
export function formatISODate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0")
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}
