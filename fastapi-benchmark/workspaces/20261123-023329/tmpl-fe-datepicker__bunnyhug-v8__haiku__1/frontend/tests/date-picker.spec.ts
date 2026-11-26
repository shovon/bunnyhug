import { expect, test } from "@playwright/test"

import {
  addDays,
  addMonths,
  buildMonthGrid,
  clampToRange,
  daysInMonth,
  formatIsoDate,
  isWithinRange,
  parseIsoDate,
  shiftByKey,
  shiftMonth,
  toRange,
} from "../src/components/DatePicker/calendar"

test("daysInMonth knows leap years", () => {
  expect(daysInMonth({ year: 2024, month: 2 })).toBe(29)
  expect(daysInMonth({ year: 2000, month: 2 })).toBe(29)
  expect(daysInMonth({ year: 2100, month: 2 })).toBe(28)
  expect(daysInMonth({ year: 2026, month: 12 })).toBe(31)
})

test("parseIsoDate accepts only real ISO calendar dates", () => {
  expect(parseIsoDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 })
  expect(parseIsoDate("2026-02-29")).toBeNull()
  expect(parseIsoDate("2026-13-01")).toBeNull()
  expect(parseIsoDate("2026-1-05")).toBeNull()
  expect(parseIsoDate("")).toBeNull()
})

test("formatIsoDate round-trips through parseIsoDate for consecutive days", () => {
  let date = { year: 1999, month: 12, day: 25 }
  for (let i = 0; i < 1500; i++) {
    expect(parseIsoDate(formatIsoDate(date))).toEqual(date)
    date = addDays(date, 1)
  }
})

test("buildMonthGrid is a Sunday-first six-week grid with each day once", () => {
  // 1 Dec 2026 is a Tuesday, so the grid starts on Sunday 29 Nov.
  const grid = buildMonthGrid({ year: 2026, month: 12 })
  expect(grid).toHaveLength(42)
  expect(grid[0]).toEqual({ date: { year: 2026, month: 11, day: 29 }, inMonth: false })
  expect(grid[2]).toEqual({ date: { year: 2026, month: 12, day: 1 }, inMonth: true })
  const inMonthDays = grid.filter((cell) => cell.inMonth).map((cell) => cell.date.day)
  expect(inMonthDays).toEqual(Array.from({ length: 31 }, (_, i) => i + 1))
})

test("month shifting wraps years and clamps the day", () => {
  expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 })
  expect(shiftMonth({ year: 2026, month: 1, day: 31 }, 1)).toEqual({
    year: 2026,
    month: 2,
    day: 28,
  })
})

test("arrow and page keys move the cursor across boundaries", () => {
  expect(shiftByKey({ year: 2026, month: 12, day: 28 }, "ArrowDown")).toEqual({
    year: 2027,
    month: 1,
    day: 4,
  })
  expect(shiftByKey({ year: 2026, month: 1, day: 1 }, "ArrowLeft")).toEqual({
    year: 2025,
    month: 12,
    day: 31,
  })
  expect(shiftByKey({ year: 2026, month: 1, day: 1 }, "Enter")).toBeNull()
})

test("range bounds limit and clamp selectable dates", () => {
  const range = toRange("2026-03-01", "2026-03-31")
  expect(isWithinRange({ year: 2026, month: 2, day: 28 }, range)).toBe(false)
  expect(isWithinRange({ year: 2026, month: 3, day: 31 }, range)).toBe(true)
  expect(clampToRange({ year: 2026, month: 4, day: 2 }, range)).toEqual({
    year: 2026,
    month: 3,
    day: 31,
  })
  expect(toRange("not-a-date", undefined).min).toBeUndefined()
})
