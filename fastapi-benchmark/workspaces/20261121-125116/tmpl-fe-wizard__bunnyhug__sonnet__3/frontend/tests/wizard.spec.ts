import { expect, test } from "@playwright/test"

import { back, goTo, initWizard, isFirst, isLast, next } from "../src/lib/wizard"

test("next advances and tracks furthest", () => {
  const s = next(initWizard(3))
  expect(s).toEqual({ count: 3, index: 1, furthest: 1 })
})

test("next stops at last step", () => {
  const s = next(next(next(initWizard(2))))
  expect(s.index).toBe(1)
  expect(isLast(s)).toBe(true)
})

test("back stops at first step and keeps furthest", () => {
  const s = back(back(next(initWizard(3))))
  expect(s).toEqual({ count: 3, index: 0, furthest: 1 })
  expect(isFirst(s)).toBe(true)
})

test("goTo only allows reached steps", () => {
  const s = back(next(next(initWizard(4))))
  expect(goTo(s, 2).index).toBe(2)
  expect(goTo(s, 3)).toBe(s)
  expect(goTo(s, -1)).toBe(s)
})

test("empty wizard is safe", () => {
  const s = initWizard(0)
  expect(next(s)).toBe(s)
  expect(back(s)).toBe(s)
})
