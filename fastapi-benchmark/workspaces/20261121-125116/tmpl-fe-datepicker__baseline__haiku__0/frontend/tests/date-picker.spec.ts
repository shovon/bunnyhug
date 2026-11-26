import { expect, test } from "@playwright/test"

import {
  addDays,
  addMonths,
  formatISODate,
  getCalendarDays,
  isDateDisabled,
  isSameDay,
  startOfMonth,
} from "../src/lib/date"

// These tests cover the pure date helpers behind the DatePicker component.
// They do not need a browser or a running backend.

test.describe("date helpers", () => {
  test("addMonths clamps to the last day of a shorter month", () => {
    const result = addMonths(new Date(2024, 0, 31), 1)
    expect(formatISODate(result)).toBe("2024-02-29")
  })

  test("addMonths crosses year boundaries", () => {
    expect(formatISODate(addMonths(new Date(2024, 11, 15), 1))).toBe(
      "2025-01-15"
    )
    expect(formatISODate(addMonths(new Date(2024, 0, 15), -1))).toBe(
      "2023-12-15"
    )
  })

  test("addDays crosses month and year boundaries", () => {
    expect(formatISODate(addDays(new Date(2024, 1, 28), 2))).toBe("2024-03-01")
    expect(formatISODate(addDays(new Date(2024, 11, 31), 1))).toBe(
      "2025-01-01"
    )
    expect(formatISODate(addDays(new Date(2024, 2, 1), -1))).toBe("2024-02-29")
  })

  test("getCalendarDays returns 42 Sunday-first days covering the month", () => {
    // March 2024 starts on a Friday, so the grid starts on Sunday Feb 25.
    const days = getCalendarDays(new Date(2024, 2, 10))
    expect(days).toHaveLength(42)
    expect(formatISODate(days[0])).toBe("2024-02-25")
    expect(days[0].getDay()).toBe(0)
    expect(days.some((d) => isSameDay(d, new Date(2024, 2, 1)))).toBe(true)
    expect(days.some((d) => isSameDay(d, new Date(2024, 2, 31)))).toBe(true)
  })

  test("startOfMonth returns the first day of the month", () => {
    expect(formatISODate(startOfMonth(new Date(2024, 4, 17)))).toBe(
      "2024-05-01"
    )
  })

  test("isDateDisabled honours inclusive min and max bounds", () => {
    const min = new Date(2024, 5, 10, 15, 30) // time-of-day must be ignored
    const max = new Date(2024, 5, 20)

    expect(isDateDisabled(new Date(2024, 5, 9), min, max)).toBe(true)
    expect(isDateDisabled(new Date(2024, 5, 10), min, max)).toBe(false)
    expect(isDateDisabled(new Date(2024, 5, 20, 23, 59), min, max)).toBe(false)
    expect(isDateDisabled(new Date(2024, 5, 21), min, max)).toBe(true)
    expect(isDateDisabled(new Date(2024, 5, 15))).toBe(false)
  })

  test("formatISODate zero-pads month and day", () => {
    expect(formatISODate(new Date(2024, 0, 5))).toBe("2024-01-05")
  })
})
