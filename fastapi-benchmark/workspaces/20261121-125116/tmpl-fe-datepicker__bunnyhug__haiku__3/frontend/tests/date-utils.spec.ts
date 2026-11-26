import { expect, test } from "@playwright/test"

import {
  addMonths,
  compareDays,
  getMonthGrid,
  isDayInRange,
  isSameDay,
  startOfDay,
} from "../src/lib/date"

test.describe("date helpers", () => {
  test("addMonths does not overflow short months", () => {
    const jan31 = new Date(2026, 0, 31)
    const result = addMonths(jan31, 1)
    expect(result.getFullYear()).toBe(2026)
    expect(result.getMonth()).toBe(1)
    expect(result.getDate()).toBe(1)
  })

  test("compareDays ignores time of day", () => {
    const morning = new Date(2026, 4, 10, 1, 0)
    const evening = new Date(2026, 4, 10, 23, 30)
    expect(compareDays(morning, evening)).toBe(0)
    expect(isSameDay(morning, evening)).toBe(true)
  })

  test("isDayInRange is inclusive and treats missing bounds as open", () => {
    const min = new Date(2026, 4, 1)
    const max = new Date(2026, 4, 31)
    expect(isDayInRange(new Date(2026, 4, 1, 12), min, max)).toBe(true)
    expect(isDayInRange(new Date(2026, 4, 31, 12), min, max)).toBe(true)
    expect(isDayInRange(new Date(2026, 3, 30), min, max)).toBe(false)
    expect(isDayInRange(new Date(2026, 5, 1), min, max)).toBe(false)
    expect(isDayInRange(new Date(1990, 0, 1))).toBe(true)
  })

  test("getMonthGrid returns 6 Sunday-first weeks containing the whole month", () => {
    // February 2026 starts on a Sunday and has 28 days.
    const grid = getMonthGrid(new Date(2026, 1, 15))
    expect(grid).toHaveLength(6)
    expect(grid.every((week) => week.length === 7)).toBe(true)
    expect(isSameDay(grid[0][0], new Date(2026, 1, 1))).toBe(true)
    expect(isSameDay(grid[5][6], new Date(2026, 2, 14))).toBe(true)
  })

  test("getMonthGrid pads the leading days from the previous month", () => {
    // March 2026 starts on a Sunday; May 2026 starts on a Friday.
    const grid = getMonthGrid(new Date(2026, 4, 1))
    expect(isSameDay(grid[0][0], new Date(2026, 3, 26))).toBe(true)
    expect(isSameDay(grid[0][5], new Date(2026, 4, 1))).toBe(true)
  })

  test("startOfDay strips the time component", () => {
    const result = startOfDay(new Date(2026, 10, 21, 17, 45))
    expect(result.getHours()).toBe(0)
    expect(result.getMinutes()).toBe(0)
    expect(result.getDate()).toBe(21)
  })
})
