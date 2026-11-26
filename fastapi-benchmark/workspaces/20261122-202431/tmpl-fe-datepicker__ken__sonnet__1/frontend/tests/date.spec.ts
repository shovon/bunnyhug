import { expect, test } from "@playwright/test"

import { monthGrid, parseISO, toISO } from "../src/lib/date"

test("toISO normalizes overflow", () => {
  expect(toISO(2024, 12, 1)).toBe("2025-01-01")
  expect(toISO(2024, 2, 0)).toBe("2024-02-29")
})

test("parseISO accepts real dates only", () => {
  expect(parseISO("2024-02-29")).toEqual({ y: 2024, m: 1, d: 29 })
  expect(parseISO("2023-02-29")).toBeNull()
  expect(parseISO("2024-2-3")).toBeNull()
  expect(parseISO("")).toBeNull()
})

test("monthGrid is 42 days starting on Sunday and covers the month", () => {
  // Feb 2026 starts on a Sunday.
  const g = monthGrid(2026, 1)
  expect(g).toHaveLength(42)
  expect(g[0].iso).toBe("2026-02-01")
  expect(g.filter((c) => c.inMonth)).toHaveLength(28)
  // Jan 2026 starts on a Thursday: 4 leading days from December.
  const j = monthGrid(2026, 0)
  expect(j[0].iso).toBe("2025-12-28")
  expect(j[0].inMonth).toBe(false)
  expect(j[4].iso).toBe("2026-01-01")
})
