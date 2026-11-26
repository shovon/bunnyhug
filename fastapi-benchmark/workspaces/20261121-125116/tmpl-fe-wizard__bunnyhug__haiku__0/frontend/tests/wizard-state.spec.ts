import { expect, test } from "@playwright/test"

import * as wizard from "../src/components/Wizard/wizard-state"

test.describe("wizard-state", () => {
  test("createWizard starts at the first step", () => {
    const s = wizard.createWizard(3)
    expect(s).toEqual({ current: 0, total: 3, furthest: 0 })
    expect(wizard.isFirst(s)).toBe(true)
    expect(wizard.isLast(s)).toBe(false)
  })

  test("createWizard rejects zero or non-integer totals", () => {
    expect(() => wizard.createWizard(0)).toThrow(RangeError)
    expect(() => wizard.createWizard(1.5)).toThrow(RangeError)
  })

  test("next advances and tracks furthest reached", () => {
    let s = wizard.createWizard(3)
    s = wizard.next(s)
    expect(s.current).toBe(1)
    expect(s.furthest).toBe(1)
    s = wizard.next(s)
    expect(wizard.isLast(s)).toBe(true)
    expect(wizard.canGoNext(s)).toBe(false)
  })

  test("next on the last step is a no-op", () => {
    const s = { current: 2, total: 3, furthest: 2 }
    expect(wizard.next(s)).toBe(s)
  })

  test("back moves backwards but never below zero", () => {
    let s = wizard.createWizard(3)
    expect(wizard.back(s)).toBe(s)
    s = wizard.next(s)
    s = wizard.back(s)
    expect(s.current).toBe(0)
    // furthest is kept so the user can return to later steps.
    expect(s.furthest).toBe(1)
  })

  test("goTo only allows reached steps", () => {
    let s = wizard.createWizard(4)
    s = wizard.next(s) // furthest = 1
    expect(wizard.goTo(s, 0).current).toBe(0)
    expect(wizard.goTo(s, 1).current).toBe(1)
    // Step 2 has not been reached: cannot skip ahead.
    expect(wizard.goTo(s, 2)).toBe(s)
    expect(wizard.goTo(s, -1)).toBe(s)
    expect(wizard.goTo(s, 1.5)).toBe(s)
  })

  test("isReachable mirrors goTo's bounds", () => {
    const s = { current: 0, total: 4, furthest: 1 }
    expect(wizard.isReachable(s, 0)).toBe(true)
    expect(wizard.isReachable(s, 1)).toBe(true)
    expect(wizard.isReachable(s, 2)).toBe(false)
    expect(wizard.isReachable(s, -1)).toBe(false)
  })

  test("progressFraction reflects the current step", () => {
    expect(wizard.progressFraction({ current: 0, total: 4, furthest: 0 })).toBe(
      0.25
    )
    expect(wizard.progressFraction({ current: 3, total: 4, furthest: 3 })).toBe(
      1
    )
  })

  test("state values are not mutated", () => {
    const s = wizard.createWizard(2)
    wizard.next(s)
    expect(s).toEqual({ current: 0, total: 2, furthest: 0 })
  })
})
