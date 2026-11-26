import { expect, test } from "@playwright/test"

import {
  addMonths,
  daysInMonth,
  isWithin,
  monthGrid,
  parseIso,
  toIso,
} from "../src/lib/calendar"

test("parseIso accepts real dates only", () => {
  expect(parseIso("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 })
  expect(parseIso("2023-02-29")).toBeNull()
  expect(parseIso("2023-13-01")).toBeNull()
  expect(parseIso("nope")).toBeNull()
})

test("daysInMonth handles leap years", () => {
  expect(daysInMonth(2024, 2)).toBe(29)
  expect(daysInMonth(2023, 2)).toBe(28)
  expect(daysInMonth(2023, 12)).toBe(31)
})

test("addMonths wraps years in both directions", () => {
  expect(addMonths(2023, 12, 1)).toEqual({ year: 2024, month: 1 })
  expect(addMonths(2024, 1, -1)).toEqual({ year: 2023, month: 12 })
  expect(addMonths(2024, 5, -17)).toEqual({ year: 2022, month: 12 })
})

test("monthGrid pads to whole weeks", () => {
  // Feb 2026 starts on Sunday and has 28 days: exactly 4 weeks.
  const feb = monthGrid(2026, 2)
  expect(feb).toHaveLength(4)
  expect(feb[0][0]).toEqual({ iso: "2026-02-01", day: 1, inMonth: true })

  // Nov 2026 starts on Sunday; with Monday start there are 6 leading days.
  const nov = monthGrid(2026, 11, 1)
  expect(nov[0][0].iso).toBe("2026-10-26")
  expect(nov[0][0].inMonth).toBe(false)
  expect(nov.every((w) => w.length === 7)).toBe(true)
})

test("isWithin respects optional bounds", () => {
  expect(isWithin("2024-05-05")).toBe(true)
  expect(isWithin("2024-05-05", "2024-05-06")).toBe(false)
  expect(isWithin("2024-05-05", undefined, "2024-05-04")).toBe(false)
  expect(isWithin("2024-05-05", "2024-05-05", "2024-05-05")).toBe(true)
  expect(toIso(5, 1, 2)).toBe("0005-01-02")
})
