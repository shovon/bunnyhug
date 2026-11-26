// Pure, domain-free calendar helpers. All dates are local-time calendar dates.

export interface YearMonth {
  year: number
  month: number // 0-11
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function addMonths({ year, month }: YearMonth, delta: number): YearMonth {
  const total = year * 12 + month + delta
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 }
}

/** Formats as YYYY-MM-DD. */
export function toISODate(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, "0")
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/** Parses YYYY-MM-DD; returns undefined for malformed or non-existent dates. */
export function parseISODate(s: string | undefined | null): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "")
  if (!match) return undefined
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(y, m - 1, d)
  date.setFullYear(y)
  return date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
    ? date
    : undefined
}

/** Six weeks of dates covering the given month, starting on `weekStart` (0 = Sunday). */
export function buildMonthGrid(
  { year, month }: YearMonth,
  weekStart = 0,
): Date[][] {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() - weekStart + 7) % 7
  return Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => new Date(year, month, 1 - offset + w * 7 + d)),
  )
}
