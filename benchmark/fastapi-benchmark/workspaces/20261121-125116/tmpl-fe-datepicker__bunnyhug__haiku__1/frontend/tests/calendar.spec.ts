import { expect, test } from "@playwright/test"

import {
  addMonths,
  getMonthGrid,
  getWeekdayLabels,
  isDateDisabled,
  moveFocusDate,
  toISODate,
} from "../src/lib/calendar"

// Pure-function tests: no page or server is needed, but they run under the
// configured projects like every other spec in this directory.

test.describe("calendar helpers", () => {
  test("month grid is always 6 weeks of 7 days", () => {
    const grid = getMonthGrid(2026, 1, 0) // February 2026
    expect(grid).toHaveLength(6)
    for (const row of grid) expect(row).toHaveLength(7)
  })

  test("month grid respects weekStartsOn (Monday start)", () => {
    // 1 Nov 2026 is a Sunday. With Monday-first weeks, the grid starts on
    // Monday 26 Oct 2026, six days earlier.
    const grid = getMonthGrid(2026, 10, 1)
    expect(toISODate(grid[0][0].date)).toBe("2026-10-26")
    expect(grid[0][0].inMonth).toBe(false)
    expect(toISODate(grid[0][6].date)).toBe("2026-11-01")
    expect(grid[0][6].inMonth).toBe(true)
  })

  test("month grid cells are contiguous calendar days", () => {
    const grid = getMonthGrid(2027, 0, 0).flat()
    for (let i = 1; i < grid.length; i++) {
      const prev = grid[i - 1].date
      const cur = grid[i].date
      expect(cur.getDate() === prev.getDate() + 1 || cur.getDate() === 1).toBe(
        true
      )
    }
  })

  test("month grid marks in-month cells correctly", () => {
    const flat = getMonthGrid(2027, 1, 0).flat() // February 2027 (28 days)
    const inMonth = flat.filter((c) => c.inMonth)
    expect(inMonth).toHaveLength(28)
    expect(inMonth.every((c) => c.date.getMonth() === 1)).toBe(true)
  })

  test("addMonths clamps to the last day of a shorter month", () => {
    expect(toISODate(addMonths(new Date(2027, 0, 31), 1))).toBe("2027-02-28")
    expect(toISODate(addMonths(new Date(2028, 0, 31), 1))).toBe("2028-02-29")
    expect(toISODate(addMonths(new Date(2026, 11, 15), 1))).toBe("2027-01-15")
    expect(toISODate(addMonths(new Date(2026, 0, 15), -1))).toBe("2025-12-15")
  })

  test("isDateDisabled honours min and max inclusively", () => {
    const min = new Date(2026, 5, 10)
    const max = new Date(2026, 5, 20)
    expect(isDateDisabled(new Date(2026, 5, 9), { min, max })).toBe(true)
    expect(isDateDisabled(new Date(2026, 5, 10), { min, max })).toBe(false)
    expect(isDateDisabled(new Date(2026, 5, 20, 23, 59), { min, max })).toBe(
      false
    )
    expect(isDateDisabled(new Date(2026, 5, 21), { min, max })).toBe(true)
    expect(isDateDisabled(new Date(2026, 5, 15))).toBe(false)
  })

  test("moveFocusDate maps keys to day, week and month steps", () => {
    const base = new Date(2026, 2, 15)
    expect(toISODate(moveFocusDate(base, "ArrowLeft")!)).toBe("2026-03-14")
    expect(toISODate(moveFocusDate(base, "ArrowRight")!)).toBe("2026-03-16")
    expect(toISODate(moveFocusDate(base, "ArrowUp")!)).toBe("2026-03-08")
    expect(toISODate(moveFocusDate(base, "ArrowDown")!)).toBe("2026-03-22")
    expect(toISODate(moveFocusDate(base, "PageUp")!)).toBe("2026-02-15")
    expect(toISODate(moveFocusDate(base, "PageDown")!)).toBe("2026-04-15")
    expect(moveFocusDate(base, "Enter")).toBeUndefined()
  })

  test("weekday labels start on the requested day", () => {
    const sundayFirst = getWeekdayLabels(0, "en-US")
    const mondayFirst = getWeekdayLabels(1, "en-US")
    expect(sundayFirst).toHaveLength(7)
    expect(mondayFirst[0]).toBe(sundayFirst[1])
    expect(mondayFirst[6]).toBe(sundayFirst[0])
  })

  test("toISODate uses local calendar fields and zero padding", () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe("2026-01-05")
  })
})
