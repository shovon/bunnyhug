import { expect, test } from "@playwright/test"

import {
  addDays,
  addMonths,
  calendarDate,
  clampToRange,
  compare,
  dayOfWeek,
  daysInMonth,
  formatISODate,
  isWithinRange,
  monthGrid,
  navigate,
  parseISODate,
} from "../src/lib/calendar-date"

const d = (year: number, month: number, day: number) => ({ year, month, day })

test.describe("calendar-date", () => {
  test("daysInMonth handles leap years", () => {
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(daysInMonth(2023, 2)).toBe(28)
    expect(daysInMonth(1900, 2)).toBe(28)
    expect(daysInMonth(2000, 2)).toBe(29)
    expect(daysInMonth(2026, 12)).toBe(31)
  })

  test("calendarDate normalises overflow, including two-digit years", () => {
    expect(calendarDate(2026, 13, 1)).toEqual(d(2027, 1, 1))
    expect(calendarDate(2026, 3, 0)).toEqual(d(2026, 2, 28))
    expect(calendarDate(50, 1, 1)).toEqual(d(50, 1, 1))
  })

  test("addDays crosses month and year boundaries", () => {
    expect(addDays(d(2026, 12, 31), 1)).toEqual(d(2027, 1, 1))
    expect(addDays(d(2026, 3, 1), -1)).toEqual(d(2026, 2, 28))
  })

  test("addMonths clamps the day", () => {
    expect(addMonths(d(2026, 1, 31), 1)).toEqual(d(2026, 2, 28))
    expect(addMonths(d(2024, 3, 31), -1)).toEqual(d(2024, 2, 29))
    expect(addMonths(d(2026, 1, 15), -1)).toEqual(d(2025, 12, 15))
    expect(addMonths(d(2026, 11, 21), 14)).toEqual(d(2028, 1, 21))
  })

  test("compare orders dates", () => {
    expect(compare(d(2026, 1, 1), d(2026, 1, 2))).toBeLessThan(0)
    expect(compare(d(2027, 1, 1), d(2026, 12, 31))).toBeGreaterThan(0)
    expect(compare(d(2026, 5, 5), d(2026, 5, 5))).toBe(0)
  })

  test("dayOfWeek", () => {
    expect(dayOfWeek(d(2026, 11, 21))).toBe(6) // Saturday
    expect(dayOfWeek(d(2000, 1, 1))).toBe(6)
  })

  test("monthGrid yields 6 weeks starting on the configured weekday", () => {
    const sunday = monthGrid(d(2026, 11, 21), 0)
    expect(sunday).toHaveLength(6)
    expect(sunday.every((w) => w.length === 7)).toBe(true)
    expect(sunday[0][0]).toEqual(d(2026, 11, 1)) // Nov 1 2026 is a Sunday
    expect(sunday[5][6]).toEqual(d(2026, 12, 12))

    const monday = monthGrid(d(2026, 11, 21), 1)
    expect(monday[0][0]).toEqual(d(2026, 10, 26))
    expect(monday.map((w) => dayOfWeek(w[0]))).toEqual([1, 1, 1, 1, 1, 1])
  })

  test("parseISODate is strict", () => {
    expect(parseISODate("2026-11-21")).toEqual(d(2026, 11, 21))
    expect(parseISODate("2024-02-29")).toEqual(d(2024, 2, 29))
    expect(parseISODate("2023-02-29")).toBeUndefined()
    expect(parseISODate("2026-13-01")).toBeUndefined()
    expect(parseISODate("2026-00-10")).toBeUndefined()
    expect(parseISODate("2026-1-1")).toBeUndefined()
    expect(parseISODate("2026-11-21T00:00:00Z")).toBeUndefined()
    expect(parseISODate("")).toBeUndefined()
    expect(parseISODate(null)).toBeUndefined()
    expect(parseISODate(undefined)).toBeUndefined()
  })

  test("formatISODate round-trips with parseISODate", () => {
    for (const s of ["2026-11-21", "0050-01-01", "1999-12-31"]) {
      const parsed = parseISODate(s)
      expect(parsed).toBeDefined()
      if (parsed) expect(formatISODate(parsed)).toBe(s)
    }
  })

  test("range checks are inclusive and open-ended", () => {
    const range = { min: d(2026, 1, 10), max: d(2026, 1, 20) }
    expect(isWithinRange(d(2026, 1, 10), range)).toBe(true)
    expect(isWithinRange(d(2026, 1, 20), range)).toBe(true)
    expect(isWithinRange(d(2026, 1, 9), range)).toBe(false)
    expect(isWithinRange(d(2026, 1, 21), range)).toBe(false)
    expect(isWithinRange(d(1, 1, 1), {})).toBe(true)
    expect(clampToRange(d(2026, 1, 1), range)).toEqual(range.min)
    expect(clampToRange(d(2026, 2, 1), range)).toEqual(range.max)
    expect(clampToRange(d(2026, 1, 15), range)).toEqual(d(2026, 1, 15))
  })

  test("navigate", () => {
    const sat = d(2026, 11, 21)
    expect(navigate(sat, "previousDay", 0)).toEqual(d(2026, 11, 20))
    expect(navigate(sat, "nextWeek", 0)).toEqual(d(2026, 11, 28))
    expect(navigate(sat, "startOfWeek", 0)).toEqual(d(2026, 11, 15))
    expect(navigate(sat, "endOfWeek", 0)).toEqual(sat)
    expect(navigate(sat, "startOfWeek", 1)).toEqual(d(2026, 11, 16))
    expect(navigate(sat, "endOfWeek", 1)).toEqual(d(2026, 11, 22))
    expect(navigate(sat, "nextYear", 0)).toEqual(d(2027, 11, 21))
    expect(navigate(d(2024, 2, 29), "nextYear", 0)).toEqual(d(2025, 2, 28))
  })
})
