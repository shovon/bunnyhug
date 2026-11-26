// Pure calendar helpers. No I/O, no domain knowledge.

export type CalendarDay = {
  date: Date
  inMonth: boolean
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

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1)
}

/** Weeks (rows of 7 days) covering the month of `month`, Sunday-first. */
export function monthGrid(month: Date): CalendarDay[][] {
  const y = month.getFullYear()
  const m = month.getMonth()
  const offset = new Date(y, m, 1).getDay()
  const count = Math.ceil((offset + new Date(y, m + 1, 0).getDate()) / 7) * 7
  const days: CalendarDay[] = Array.from({ length: count }, (_, i) => {
    const date = new Date(y, m, 1 - offset + i)
    return { date, inMonth: date.getMonth() === m }
  })
  return Array.from({ length: count / 7 }, (_, w) =>
    days.slice(w * 7, w * 7 + 7),
  )
}

/** Format as yyyy-mm-dd (local time). */
export function toISODate(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0")
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Parse yyyy-mm-dd; returns undefined if malformed or not a real date. */
export function parseISODate(s: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!match) return undefined
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
    ? date
    : undefined
}

export function isWithin(d: Date, min?: Date, max?: Date): boolean {
  const t = startOfDay(d).getTime()
  if (min && t < startOfDay(min).getTime()) return false
  if (max && t > startOfDay(max).getTime()) return false
  return true
}
