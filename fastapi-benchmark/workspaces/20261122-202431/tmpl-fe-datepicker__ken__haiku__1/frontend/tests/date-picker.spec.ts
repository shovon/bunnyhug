import { expect, test } from "@playwright/test"
import { buildMonthGrid } from "../src/components/ui/date-picker"

const DAY = 24 * 60 * 60 * 1000

test("month grid is six Sunday-first weeks", () => {
  for (let month = 0; month < 12; month++) {
    const grid = buildMonthGrid(2026, month)
    expect(grid).toHaveLength(42)
    expect(grid[0].getDay()).toBe(0)
    expect(grid.some((d) => d.getMonth() === month && d.getDate() === 1)).toBe(
      true,
    )
  }
})

test("month grid holds consecutive days", () => {
  const grid = buildMonthGrid(2028, 1) // leap February
  for (let i = 1; i < grid.length; i++) {
    expect(Math.round((grid[i].getTime() - grid[i - 1].getTime()) / DAY)).toBe(1)
  }
})

test("month grid pads with the previous month's tail", () => {
  // Nov 1 2026 is a Sunday; Dec 1 2026 is a Tuesday, so the grid starts Sun Nov 29.
  const grid = buildMonthGrid(2026, 11)
  expect(grid[0]).toEqual(new Date(2026, 10, 29))
  expect(grid[2]).toEqual(new Date(2026, 11, 1))
})
