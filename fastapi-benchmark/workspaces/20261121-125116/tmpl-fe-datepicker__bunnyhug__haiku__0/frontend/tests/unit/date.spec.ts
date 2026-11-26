import { expect, test } from "@playwright/test"

import {
  addDays,
  addMonths,
  formatISODate,
  getCalendarGrid,
  getWeekdayLabels,
  isDateInRange,
  isSameDay,
  parseISODate,
} from "../../src/lib/date"

// Pure-function tests for the date-picker's calendar math. These don't touch
// the browser or the backend; they run under the Playwright runner.

test.describe("date helpers", () => {
  test("getCalendarGrid returns 42 cells starting on the given weekday", () => {
    // June 2026 starts on a Monday.
    const sundayStart = getCalendarGrid(2026, 5, 0)
    expect(sundayStart).toHaveLength(42)
    expect(formatISODate(sundayStart[0])).toBe("2026-05-31")
    expect(formatISODate(sundayStart[1])).toBe("2026-06-01")

    const mondayStart = getCalendarGrid(2026, 5, 1)
    expect(formatISODate(mondayStart[0])).toBe("2026-06-01")
  })

  test("getCalendarGrid covers every day of the month", () => {
    const grid = getCalendarGrid(2026, 1, 0) // February 2026
    const inMonth = grid.filter((d) => d.getMonth() === 1)
    expect(inMonth).toHaveLength(28)
    expect(formatISODate(inMonth[0])).toBe("2026-02-01")
    expect(formatISODate(inMonth[27])).toBe("2026-02-28")
  })

  test("addMonths clamps the day to the end of a shorter month", () => {
    const jan31 = new Date(2026, 0, 31)
    expect(formatISODate(addMonths(jan31, 1))).toBe("2026-02-28")
    expect(formatISODate(addMonths(new Date(2028, 0, 31), 1))).toBe("2028-02-29")
    expect(formatISODate(addMonths(jan31, -1))).toBe("2025-12-31")
  })

  test("addDays crosses month and year boundaries", () => {
    expect(formatISODate(addDays(new Date(2026, 11, 31), 1))).toBe("2027-01-01")
    expect(formatISODate(addDays(new Date(2026, 2, 1), -1))).toBe("2026-02-28")
  })

  test("parseISODate round-trips with formatISODate", () => {
    const parsed = parseISODate("2026-07-04")
    expect(parsed).toBeDefined()
    expect(formatISODate(parsed as Date)).toBe("2026-07-04")
  })

  test("parseISODate rejects malformed and non-existent dates", () => {
    expect(parseISODate("2026-02-31")).toBeUndefined()
    expect(parseISODate("2026-13-01")).toBeUndefined()
    expect(parseISODate("2025-02-29")).toBeUndefined()
    expect(parseISODate("2026-7-4")).toBeUndefined()
    expect(parseISODate("not a date")).toBeUndefined()
    expect(parseISODate("")).toBeUndefined()
  })

  test("isDateInRange honours inclusive min/max and ignores time of day", () => {
    const min = new Date(2026, 3, 1, 15, 30)
    const max = new Date(2026, 3, 30, 8, 0)
    expect(isDateInRange(new Date(2026, 3, 1, 0, 0), min, max)).toBe(true)
    expect(isDateInRange(new Date(2026, 3, 30, 23, 59), min, max)).toBe(true)
    expect(isDateInRange(new Date(2026, 2, 31), min, max)).toBe(false)
    expect(isDateInRange(new Date(2026, 4, 1), min, max)).toBe(false)
    expect(isDateInRange(new Date(2000, 0, 1))).toBe(true)
  })

  test("isSameDay ignores time of day", () => {
    expect(isSameDay(new Date(2026, 5, 1, 1), new Date(2026, 5, 1, 23))).toBe(true)
    expect(isSameDay(new Date(2026, 5, 1), new Date(2026, 5, 2))).toBe(false)
  })

  test("getWeekdayLabels has seven entries rotated to the start day", () => {
    const sunday = getWeekdayLabels(0, "en-US")
    const monday = getWeekdayLabels(1, "en-US")
    expect(sunday).toHaveLength(7)
    expect(monday).toHaveLength(7)
    expect(monday).toEqual([...sunday.slice(1), sunday[0]])
  })
})
