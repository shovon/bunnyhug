import { expect, test } from "@playwright/test"

import {
  buildMonthGrid,
  formatISODate,
  isDateDisabled,
  parseISODate,
} from "../src/lib/date"

test("a day outside the inclusive min/max range is disabled", () => {
  const min = new Date(2026, 2, 10)
  const max = new Date(2026, 2, 20)
  expect(isDateDisabled(new Date(2026, 2, 9, 23, 59), { min, max })).toBe(true)
  expect(isDateDisabled(new Date(2026, 2, 10, 0, 0), { min, max })).toBe(false)
  expect(isDateDisabled(new Date(2026, 2, 20, 23, 59), { min, max })).toBe(false)
  expect(isDateDisabled(new Date(2026, 2, 21), { min, max })).toBe(true)
  expect(isDateDisabled(new Date(2026, 2, 21))).toBe(false)
})

test("month grid is 42 Sunday-first days that include the 1st", () => {
  // 2026-02-01 is a Sunday, so no leading spill-over.
  const feb = buildMonthGrid(2026, 1)
  expect(feb).toHaveLength(42)
  expect(feb[0]).toEqual(new Date(2026, 1, 1))
  expect(feb[0].getDay()).toBe(0)

  // 2026-05-01 is a Friday, so the grid starts on Sunday 2026-04-26.
  const may = buildMonthGrid(2026, 4)
  expect(may).toHaveLength(42)
  expect(may[0]).toEqual(new Date(2026, 3, 26))
  expect(may[5]).toEqual(new Date(2026, 4, 1))
})

test("ISO round-trip, and impossible dates are rejected", () => {
  expect(formatISODate(new Date(2026, 0, 5))).toBe("2026-01-05")
  expect(parseISODate("2026-01-05")).toEqual(new Date(2026, 0, 5))
  expect(parseISODate("2026-02-31")).toBeUndefined()
  expect(parseISODate("2026-13-01")).toBeUndefined()
  expect(parseISODate("26-01-05")).toBeUndefined()
})
