import { expect, test } from "@playwright/test"

import { back, goTo, initWizard, isFirst, isLast, next } from "../src/lib/wizard"

test("starts at the first step", () => {
  const s = initWizard(3)
  expect(s.index).toBe(0)
  expect(isFirst(s)).toBe(true)
  expect(isLast(s)).toBe(false)
})

test("next and back stay within bounds", () => {
  let s = initWizard(2)
  s = next(next(s))
  expect(s.index).toBe(1)
  expect(isLast(s)).toBe(true)
  s = back(back(s))
  expect(s.index).toBe(0)
})

test("goTo clamps and empty wizard is safe", () => {
  expect(goTo(initWizard(3), 99).index).toBe(2)
  expect(goTo(initWizard(3), -5).index).toBe(0)
  expect(initWizard(0).index).toBe(0)
})
