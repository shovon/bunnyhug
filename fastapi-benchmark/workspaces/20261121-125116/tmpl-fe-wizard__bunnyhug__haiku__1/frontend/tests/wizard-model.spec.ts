import { expect, test } from "@playwright/test"

import {
  back,
  createWizardState,
  goTo,
  isFirstStep,
  isLastStep,
  next,
  wizardReducer,
} from "../src/components/Wizard/wizard-model"

// Pure-logic tests: no page or browser interaction is used.

test.describe("wizard-model", () => {
  test("createWizardState starts at the first step", () => {
    expect(createWizardState(3)).toEqual({ current: 0, count: 3 })
  })

  test("createWizardState rejects zero, negative, and non-integer counts", () => {
    expect(() => createWizardState(0)).toThrow(RangeError)
    expect(() => createWizardState(-1)).toThrow(RangeError)
    expect(() => createWizardState(1.5)).toThrow(RangeError)
  })

  test("next and back move one step at a time", () => {
    const s0 = createWizardState(3)
    const s1 = next(s0)
    const s2 = next(s1)
    expect(s2.current).toBe(2)
    expect(back(s2).current).toBe(1)
  })

  test("next clamps at the last step", () => {
    const last = { current: 2, count: 3 }
    expect(next(last)).toBe(last)
  })

  test("back clamps at the first step", () => {
    const first = createWizardState(3)
    expect(back(first)).toBe(first)
  })

  test("goTo jumps to any valid index and ignores invalid ones", () => {
    const s = createWizardState(4)
    expect(goTo(s, 3).current).toBe(3)
    expect(goTo(s, 0).current).toBe(0)
    expect(goTo(s, 4)).toBe(s)
    expect(goTo(s, -1)).toBe(s)
    expect(goTo(s, 1.5)).toBe(s)
  })

  test("first and last step predicates", () => {
    const s = createWizardState(2)
    expect(isFirstStep(s)).toBe(true)
    expect(isLastStep(s)).toBe(false)
    expect(isFirstStep(next(s))).toBe(false)
    expect(isLastStep(next(s))).toBe(true)
  })

  test("wizardReducer dispatches each action to its transition", () => {
    const s = createWizardState(3)
    const forward = wizardReducer(s, { type: "next" })
    expect(forward.current).toBe(1)
    expect(wizardReducer(forward, { type: "back" }).current).toBe(0)
    expect(wizardReducer(s, { type: "goTo", index: 2 }).current).toBe(2)
  })
})
