import { expect, test } from "@playwright/test"

import { initialWizard, isFirst, isLast, wizardReducer } from "../src/lib/wizard"

test("next/back stay within bounds", () => {
  let s = initialWizard(3)
  expect(isFirst(s)).toBe(true)
  s = wizardReducer(s, { type: "back" })
  expect(s.index).toBe(0)
  s = wizardReducer(wizardReducer(s, { type: "next" }), { type: "next" })
  expect(isLast(s)).toBe(true)
  s = wizardReducer(s, { type: "next" })
  expect(s.index).toBe(2)
})

test("goto clamps", () => {
  const s = initialWizard(3)
  expect(wizardReducer(s, { type: "goto", index: 99 }).index).toBe(2)
  expect(wizardReducer(s, { type: "goto", index: -4 }).index).toBe(0)
})

test("empty wizard is safe", () => {
  const s = initialWizard(0)
  expect(wizardReducer(s, { type: "next" }).index).toBe(0)
})
