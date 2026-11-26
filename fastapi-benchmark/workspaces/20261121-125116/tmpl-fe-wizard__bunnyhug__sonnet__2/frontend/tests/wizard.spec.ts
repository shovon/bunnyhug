import { expect, test } from "@playwright/test"

import { initWizard, isFirst, isLast, wizardReducer } from "../src/lib/wizard"

test("next advances and clamps at the last step", () => {
  let s = initWizard(2)
  expect(isFirst(s)).toBe(true)
  s = wizardReducer(s, { type: "next" })
  expect(s.index).toBe(1)
  expect(isLast(s)).toBe(true)
  s = wizardReducer(s, { type: "next" })
  expect(s.index).toBe(1)
})

test("back clamps at the first step and keeps furthest", () => {
  let s = initWizard(3)
  s = wizardReducer(s, { type: "next" })
  s = wizardReducer(s, { type: "back" })
  s = wizardReducer(s, { type: "back" })
  expect(s.index).toBe(0)
  expect(s.furthest).toBe(1)
})

test("goTo only allows reached steps", () => {
  let s = initWizard(4)
  s = wizardReducer(s, { type: "next" })
  s = wizardReducer(s, { type: "goTo", index: 3 })
  expect(s.index).toBe(1)
  s = wizardReducer(s, { type: "goTo", index: 0 })
  expect(s.index).toBe(0)
  s = wizardReducer(s, { type: "goTo", index: 1 })
  expect(s.index).toBe(1)
  s = wizardReducer(s, { type: "goTo", index: -1 })
  expect(s.index).toBe(1)
})

test("empty wizard is stable", () => {
  const s = wizardReducer(initWizard(0), { type: "next" })
  expect(s.index).toBe(0)
})
