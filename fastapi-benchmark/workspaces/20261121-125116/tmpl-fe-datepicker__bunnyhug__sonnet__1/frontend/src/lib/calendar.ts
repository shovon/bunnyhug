// Pure, domain-free calendar helpers. No I/O, no React.

/** Returns the weeks (rows of 7 days) covering the given month. `month` is 0-11. */
export function buildMonthGrid(
  year: number,
  month: number,
  weekStartsOn: number = 0,
): Date[][] {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() - weekStartsOn + 7) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const weekCount = Math.ceil((offset + daysInMonth) / 7)
  const weeks: Date[][] = []
  for (let w = 0; w < weekCount; w++) {
    const week: Date[] = []
    for (let d = 0; d < 7; d++) {
      week.push(new Date(year, month, 1 - offset + w * 7 + d))
    }
    weeks.push(week)
  }
  return weeks
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Returns a new date shifted by whole months, anchored to the 1st of the month. */
export function addMonths(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1)
}

/** Formats as local-time `YYYY-MM-DD`. */
export function toISODate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** Parses `YYYY-MM-DD` as a local date; returns undefined if invalid. */
export function parseISODate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
    ? date
    : undefined
}
