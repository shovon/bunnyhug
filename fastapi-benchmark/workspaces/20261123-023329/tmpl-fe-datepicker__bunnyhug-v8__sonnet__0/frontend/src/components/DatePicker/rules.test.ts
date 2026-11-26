import { describe, expect, it } from "vitest"
import { formatIsoDate, isSelectable, monthGrid, parseIsoDate, shiftMonth } from "./rules"

describe("DatePicker rules", () => {
  it("round-trips ISO dates and rejects impossible ones", () => {
    expect(formatIsoDate(parseIsoDate("2024-02-29")!)).toBe("2024-02-29")
    expect(parseIsoDate("2023-02-29")).toBeNull()
    expect(parseIsoDate("nope")).toBeNull()
  })

  it("builds a 42-day grid starting on Sunday that contains the month", () => {
    const grid = monthGrid(2026, 10)
    expect(grid).toHaveLength(42)
    expect(grid[0].getDay()).toBe(0)
    expect(grid.some((d) => formatIsoDate(d) === "2026-11-30")).toBe(true)
  })

  it("applies inclusive bounds", () => {
    const d = parseIsoDate("2026-11-23")!
    expect(isSelectable(d, "2026-11-23" as never, "2026-11-23" as never)).toBe(true)
    expect(isSelectable(d, "2026-11-24" as never)).toBe(false)
  })

  it("shifts months across year boundaries", () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 })
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 })
  })
})
