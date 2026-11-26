import { expect, test } from "@playwright/test"

import { monthGrid, sameDay, toISODate } from "../src/lib/calendar"

test("monthGrid starts on Sunday and contains the whole month", () => {
  // Feb 2024: leap year, the 1st is a Thursday.
  const g = monthGrid(2024, 1)
  expect(g).toHaveLength(42)
  expect(g[0].getDay()).toBe(0)
  expect(toISODate(g[0])).toBe("2024-01-28")
  expect(g.filter((d) => d.getMonth() === 1)).toHaveLength(29)
})

test("monthGrid handles a month starting on Sunday", () => {
  // Sep 2024 starts on a Sunday: no leading days.
  expect(toISODate(monthGrid(2024, 8)[0])).toBe("2024-09-01")
})

test("monthGrid wraps year boundaries", () => {
  expect(toISODate(monthGrid(2025, 0)[0])).toBe("2024-12-29")
})

test("sameDay ignores time and handles undefined", () => {
  expect(sameDay(new Date(2024, 0, 1, 3), new Date(2024, 0, 1, 22))).toBe(true)
  expect(sameDay(new Date(2024, 0, 1), new Date(2024, 0, 2))).toBe(false)
  expect(sameDay(undefined, new Date())).toBe(false)
})

test("toISODate pads and uses local time", () => {
  expect(toISODate(new Date(2024, 2, 5, 23, 59))).toBe("2024-03-05")
})
