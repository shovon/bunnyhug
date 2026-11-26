// Local calendar date <-> "YYYY-MM-DD" (the value a native date input uses).
// Not toISOString(): that is UTC and shifts the day for zones west of Greenwich.

export function toInputValue(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return ""
  const y = String(date.getFullYear()).padStart(4, "0")
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function fromInputValue(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const [y, m, d] = match.slice(1).map(Number)
  const date = new Date(y, m - 1, d)
  // Date silently rolls 2026-02-31 over to March; reject that.
  if (date.getMonth() !== m - 1 || date.getDate() !== d) return undefined
  return date
}
