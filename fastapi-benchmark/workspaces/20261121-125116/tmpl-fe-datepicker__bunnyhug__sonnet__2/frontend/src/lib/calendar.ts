// Pure calendar helpers. No domain knowledge, no I/O.

export type CalendarDay = { date: Date; inMonth: boolean }

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1)
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Weeks (rows of 7 days, Sunday-first) covering the month of `month`. */
export function monthGrid(month: Date): CalendarDay[][] {
  const year = month.getFullYear()
  const m = month.getMonth()
  const first = new Date(year, m, 1)
  const daysInMonth = new Date(year, m + 1, 0).getDate()
  const rows = Math.ceil((first.getDay() + daysInMonth) / 7)
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => {
      const date = new Date(year, m, 1 - first.getDay() + r * 7 + c)
      return { date, inMonth: date.getMonth() === m }
    }),
  )
}

/** Formats as YYYY-MM-DD (local time). */
export function toISODate(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0")
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Parses YYYY-MM-DD; returns undefined if malformed or not a real date. */
export function parseISODate(s: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return undefined
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(y, mo - 1, d)
  return date.getFullYear() === y &&
    date.getMonth() === mo - 1 &&
    date.getDate() === d
    ? date
    : undefined
}
