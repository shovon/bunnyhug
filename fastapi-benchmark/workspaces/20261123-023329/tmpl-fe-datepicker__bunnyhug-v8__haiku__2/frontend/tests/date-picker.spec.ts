import { expect, test } from "@playwright/test"

import {
  addMonths,
  buildMonthGrid,
  formatISODate,
  isDisabledDate,
  parseISODate,
} from "../src/lib/date-picker"

test("ISO format and parse round-trip for every day in 1900-2100", () => {
  const end = new Date(2100, 0, 1).getTime()
  for (
    let d = new Date(1900, 0, 1);
    d.getTime() < end;
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  ) {
    const parsed = parseISODate(formatISODate(d))
    expect(parsed?.getTime()).toBe(d.getTime())
  }
})

test("parseISODate rejects malformed and impossible dates", () => {
  expect(parseISODate("2026-02-30")).toBeUndefined()
  expect(parseISODate("2025-02-29")).toBeUndefined()
  expect(parseISODate("2026-13-01")).toBeUndefined()
  expect(parseISODate("2026-1-01")).toBeUndefined()
  expect(parseISODate("not a date")).toBeUndefined()
  expect(parseISODate("2028-02-29")).toBeDefined()
})

test("addMonths clamps the day to the end of the target month", () => {
  const result = addMonths(new Date(2026, 0, 31), 1)
  expect(formatISODate(result)).toBe("2026-02-28")
  expect(formatISODate(addMonths(new Date(2026, 0, 15), -1))).toBe("2025-12-15")
})

test("buildMonthGrid is six Sunday-first weeks containing the whole month", () => {
  // November 2026 starts on a Sunday, so the first cell is Nov 1.
  const grid = buildMonthGrid(new Date(2026, 10, 1))
  expect(grid).toHaveLength(6)
  expect(grid.every((week) => week.length === 7)).toBe(true)
  expect(formatISODate(grid[0][0].date)).toBe("2026-11-01")

  const inMonth = grid.flat().filter((c) => c.inMonth)
  expect(inMonth).toHaveLength(30)
})

test("isDisabledDate treats min and max as inclusive bounds", () => {
  const min = new Date(2026, 5, 10, 18, 30)
  const max = new Date(2026, 5, 20, 7, 0)
  expect(isDisabledDate(new Date(2026, 5, 9), { min, max })).toBe(true)
  expect(isDisabledDate(new Date(2026, 5, 10, 0, 0), { min, max })).toBe(false)
  expect(isDisabledDate(new Date(2026, 5, 20, 23, 59), { min, max })).toBe(false)
  expect(isDisabledDate(new Date(2026, 5, 21), { min, max })).toBe(true)
  expect(isDisabledDate(new Date(2000, 0, 1), {})).toBe(false)
})
