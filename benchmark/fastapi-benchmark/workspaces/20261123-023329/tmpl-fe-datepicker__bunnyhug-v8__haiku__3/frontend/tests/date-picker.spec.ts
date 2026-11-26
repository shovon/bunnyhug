import { expect, test } from "@playwright/test"
import {
  buildMonthGrid,
  formatISODate,
  isDateDisabled,
  parseISODate,
} from "../src/components/DatePicker/dateUtils"

test("month grid is 42 cells, starts on the chosen weekday, and contains the 1st", () => {
  for (let month = 0; month < 12; month++) {
    for (const weekStartsOn of [0, 1] as const) {
      const grid = buildMonthGrid(2026, month, weekStartsOn)
      expect(grid).toHaveLength(42)
      expect(grid[0].getDay()).toBe(weekStartsOn)
      const firstOfMonth = grid.find(
        (d) => d.getMonth() === month && d.getDate() === 1
      )
      expect(firstOfMonth).toBeDefined()
    }
  }
})

test("bounds are inclusive at day precision", () => {
  const min = new Date(2026, 4, 10, 15, 30)
  const max = new Date(2026, 4, 20, 8, 0)
  expect(isDateDisabled(new Date(2026, 4, 9), { min, max })).toBe(true)
  expect(isDateDisabled(new Date(2026, 4, 10, 0, 1), { min, max })).toBe(false)
  expect(isDateDisabled(new Date(2026, 4, 20, 23, 59), { min, max })).toBe(false)
  expect(isDateDisabled(new Date(2026, 4, 21), { min, max })).toBe(true)
  expect(isDateDisabled(new Date(2026, 4, 21), {})).toBe(false)
})

test("ISO parse round-trips and rejects non-calendar dates", () => {
  const date = parseISODate("2028-02-29")
  expect(date).not.toBeNull()
  expect(formatISODate(date as Date)).toBe("2028-02-29")
  expect(parseISODate("2026-02-29")).toBeNull()
  expect(parseISODate("2026-13-01")).toBeNull()
  expect(parseISODate("26-01-01")).toBeNull()
})
