// Dates cross this module as "YYYY-MM-DD" strings, local calendar days.
// No Date objects in state, so no timezone shifts.

const pad = (n: number) => String(n).padStart(2, "0")

export function toISO(y: number, m: number, d: number): string {
  // Date normalizes overflow (month 12 -> next year, day 0 -> prev month).
  const dt = new Date(y, m, d)
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
}

export function parseISO(s: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2]) - 1
  const d = Number(match[3])
  return toISO(y, m, d) === s ? { y, m, d } : null // rejects 2024-02-31
}

export type Cell = { iso: string; day: number; inMonth: boolean }

// Always 6 weeks, Sunday first, so the grid doesn't change height.
export function monthGrid(y: number, m: number): Cell[] {
  const start = 1 - new Date(y, m, 1).getDay()
  const cells: Cell[] = []
  for (let i = 0; i < 42; i++) {
    const dt = new Date(y, m, start + i)
    cells.push({
      iso: toISO(y, m, start + i),
      day: dt.getDate(),
      inMonth: dt.getMonth() === new Date(y, m, 1).getMonth(),
    })
  }
  return cells
}

export function todayISO(): string {
  const n = new Date()
  return toISO(n.getFullYear(), n.getMonth(), n.getDate())
}
