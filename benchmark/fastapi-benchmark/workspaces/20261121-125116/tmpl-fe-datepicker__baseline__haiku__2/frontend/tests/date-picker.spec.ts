import { expect, test } from "@playwright/test"
import {
  getMonthGrid,
  isDateDisabled,
  isSameDay,
  parseISODate,
  shiftMonth,
  toISODate,
} from "../src/lib/date"

test.describe("date helpers", () => {
  test("getMonthGrid returns 42 cells starting on the configured weekday", () => {
    // November 1, 2026 is a Monday.
    const sundayStart = getMonthGrid(2026, 10, 0)
    expect(sundayStart).toHaveLength(42)
    expect(sundayStart[0].getDay()).toBe(0)
    expect(isSameDay(sundayStart[0], new Date(2026, 9, 25))).toBe(true)

    const mondayStart = getMonthGrid(2026, 10, 1)
    expect(mondayStart[0].getDay()).toBe(1)
    expect(isSameDay(mondayStart[0], new Date(2026, 10, 1))).toBe(true)
  })

  test("getMonthGrid pads with adjacent-month days and includes every day of the month", () => {
    const grid = getMonthGrid(2026, 1, 0) // February 2026
    const inMonth = grid.filter((d) => d.getMonth() === 1)
    expect(inMonth).toHaveLength(28)
    expect(inMonth[0].getDate()).toBe(1)
    expect(inMonth[27].getDate()).toBe(28)
  })

  test("shiftMonth moves to the first of the target month without overflow", () => {
    const shifted = shiftMonth(new Date(2026, 0, 31), 1)
    expect(toISODate(shifted)).toBe("2026-02-01")
    expect(toISODate(shiftMonth(new Date(2026, 0, 15), -1))).toBe("2025-12-01")
  })

  test("parseISODate accepts valid dates and rejects impossible ones", () => {
    expect(toISODate(parseISODate("2026-11-21")!)).toBe("2026-11-21")
    expect(parseISODate("2026-02-31")).toBeUndefined()
    expect(parseISODate("2026-13-01")).toBeUndefined()
    expect(parseISODate("21/11/2026")).toBeUndefined()
    expect(parseISODate("")).toBeUndefined()
  })

  test("isDateDisabled respects inclusive min and max bounds", () => {
    const min = new Date(2026, 5, 10)
    const max = new Date(2026, 5, 20)
    expect(isDateDisabled(new Date(2026, 5, 9), min, max)).toBe(true)
    expect(isDateDisabled(new Date(2026, 5, 10), min, max)).toBe(false)
    expect(isDateDisabled(new Date(2026, 5, 20, 15, 30), min, max)).toBe(false)
    expect(isDateDisabled(new Date(2026, 5, 21), min, max)).toBe(true)
    expect(isDateDisabled(new Date(2026, 5, 1))).toBe(false)
  })
})
