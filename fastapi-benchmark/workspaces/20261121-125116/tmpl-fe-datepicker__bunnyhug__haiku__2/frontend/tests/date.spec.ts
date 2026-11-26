import { expect, test } from "@playwright/test"
import {
  addDays,
  addMonths,
  buildMonthGrid,
  clampDate,
  compareDates,
  daysInMonth,
  formatIsoDate,
  isDateInBounds,
  isLeapYear,
  parseIsoDate,
  weekdayIndex,
} from "../src/lib/date"

test.describe("calendar date helpers", () => {
  test("leap years follow the Gregorian rule", () => {
    expect(isLeapYear(2024)).toBe(true)
    expect(isLeapYear(2000)).toBe(true)
    expect(isLeapYear(1900)).toBe(false)
    expect(isLeapYear(2026)).toBe(false)
  })

  test("daysInMonth handles February in leap and common years", () => {
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(daysInMonth(2026, 2)).toBe(28)
    expect(daysInMonth(2026, 4)).toBe(30)
    expect(daysInMonth(2026, 12)).toBe(31)
  })

  test("parseIsoDate accepts only strict, real calendar dates", () => {
    expect(parseIsoDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 })
    expect(parseIsoDate("2023-02-29")).toBeUndefined()
    expect(parseIsoDate("2024-13-01")).toBeUndefined()
    expect(parseIsoDate("2024-00-10")).toBeUndefined()
    expect(parseIsoDate("2024-1-01")).toBeUndefined()
    expect(parseIsoDate("2024-01-01T00:00:00Z")).toBeUndefined()
    expect(parseIsoDate("")).toBeUndefined()
    expect(parseIsoDate(undefined)).toBeUndefined()
    expect(parseIsoDate(null)).toBeUndefined()
  })

  test("formatIsoDate round-trips through parseIsoDate", () => {
    const date = { year: 2026, month: 11, day: 21 }
    expect(formatIsoDate(date)).toBe("2026-11-21")
    expect(parseIsoDate(formatIsoDate(date))).toEqual(date)
  })

  test("addDays crosses month, year and leap-day boundaries", () => {
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({
      year: 2027,
      month: 1,
      day: 1,
    })
    expect(addDays({ year: 2024, month: 2, day: 28 }, 1)).toEqual({
      year: 2024,
      month: 2,
      day: 29,
    })
    expect(addDays({ year: 2026, month: 3, day: 1 }, -1)).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    })
  })

  test("addMonths clamps the day to the target month length", () => {
    expect(addMonths({ year: 2026, month: 1, day: 31 }, 1)).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    })
    expect(addMonths({ year: 2026, month: 1, day: 15 }, -2)).toEqual({
      year: 2025,
      month: 11,
      day: 15,
    })
  })

  test("weekdayIndex is 0 for Sunday", () => {
    // 2026-11-01 is a Sunday; 2026-11-21 is a Saturday.
    expect(weekdayIndex({ year: 2026, month: 11, day: 1 })).toBe(0)
    expect(weekdayIndex({ year: 2026, month: 11, day: 21 })).toBe(6)
  })

  test("compareDates orders by calendar day", () => {
    const a = { year: 2026, month: 1, day: 9 }
    const b = { year: 2026, month: 1, day: 10 }
    expect(compareDates(a, b)).toBeLessThan(0)
    expect(compareDates(b, a)).toBeGreaterThan(0)
    expect(compareDates(a, { ...a })).toBe(0)
  })

  test("clampDate and isDateInBounds respect optional bounds", () => {
    const min = { year: 2026, month: 11, day: 10 }
    const max = { year: 2026, month: 11, day: 20 }
    const inside = { year: 2026, month: 11, day: 15 }
    expect(clampDate({ year: 2026, month: 11, day: 1 }, min, max)).toEqual(min)
    expect(clampDate({ year: 2026, month: 12, day: 1 }, min, max)).toEqual(max)
    expect(clampDate(inside, min, max)).toEqual(inside)
    expect(clampDate({ year: 2000, month: 1, day: 1 })).toEqual({
      year: 2000,
      month: 1,
      day: 1,
    })
    expect(isDateInBounds(inside, min, max)).toBe(true)
    expect(isDateInBounds({ year: 2026, month: 11, day: 21 }, min, max)).toBe(false)
    expect(isDateInBounds(inside)).toBe(true)
  })

  test("buildMonthGrid returns 42 contiguous days containing the whole month", () => {
    const grid = buildMonthGrid({ year: 2026, month: 11 }, 0)
    expect(grid).toHaveLength(42)
    expect(formatIsoDate(grid[0])).toBe("2026-11-01")
    expect(formatIsoDate(grid[41])).toBe("2026-12-12")
    for (let day = 1; day <= 30; day += 1) {
      expect(grid.some((cell) => cell.month === 11 && cell.day === day)).toBe(true)
    }
  })

  test("buildMonthGrid aligns the first cell to weekStartsOn", () => {
    // Nov 1 2026 is a Sunday, so the Monday-start grid begins on Oct 26.
    const grid = buildMonthGrid({ year: 2026, month: 11 }, 1)
    expect(formatIsoDate(grid[0])).toBe("2026-10-26")
    expect(weekdayIndex(grid[0])).toBe(1)
  })
})
