import { expect, test } from "@playwright/test"

import {
  initialWizardState,
  isLastStep,
  isReachable,
  issuesToFieldErrors,
  type WizardState,
  wizardReducer,
} from "../src/lib/wizard"

const COUNT = 3

test.describe("wizardReducer", () => {
  test("starts at the first step with nothing beyond it reached", () => {
    expect(initialWizardState).toEqual({ current: 0, furthest: 0 })
  })

  test("next advances and records the furthest step reached", () => {
    let state: WizardState = initialWizardState
    state = wizardReducer(state, { type: "next", count: COUNT })
    expect(state).toEqual({ current: 1, furthest: 1 })
    state = wizardReducer(state, { type: "next", count: COUNT })
    expect(state).toEqual({ current: 2, furthest: 2 })
  })

  test("next is a no-op on the last step", () => {
    const last: WizardState = { current: 2, furthest: 2 }
    expect(wizardReducer(last, { type: "next", count: COUNT })).toBe(last)
  })

  test("back moves one step earlier and keeps furthest", () => {
    const state = wizardReducer(
      { current: 2, furthest: 2 },
      { type: "back" },
    )
    expect(state).toEqual({ current: 1, furthest: 2 })
  })

  test("back is a no-op on the first step", () => {
    const first = initialWizardState
    expect(wizardReducer(first, { type: "back" })).toBe(first)
  })

  test("goTo can return to any step already reached", () => {
    const state = wizardReducer(
      { current: 2, furthest: 2 },
      { type: "goTo", index: 0, count: COUNT },
    )
    expect(state).toEqual({ current: 0, furthest: 2 })
  })

  test("goTo cannot skip ahead past the furthest step reached", () => {
    const start: WizardState = { current: 0, furthest: 0 }
    expect(
      wizardReducer(start, { type: "goTo", index: 2, count: COUNT }),
    ).toBe(start)
  })

  test("goTo rejects out-of-range and non-integer indexes", () => {
    const start: WizardState = { current: 0, furthest: 2 }
    expect(
      wizardReducer(start, { type: "goTo", index: -1, count: COUNT }),
    ).toBe(start)
    expect(
      wizardReducer(start, { type: "goTo", index: 1.5, count: COUNT }),
    ).toBe(start)
    expect(
      wizardReducer(start, { type: "goTo", index: 3, count: COUNT }),
    ).toBe(start)
  })
})

test.describe("isReachable / isLastStep", () => {
  test("isReachable is bounded by both furthest and count", () => {
    expect(isReachable(0, 0, COUNT)).toBe(true)
    expect(isReachable(1, 0, COUNT)).toBe(false)
    expect(isReachable(2, 5, COUNT)).toBe(true)
    expect(isReachable(3, 5, COUNT)).toBe(false)
  })

  test("isLastStep detects the final index", () => {
    expect(isLastStep({ current: 1, furthest: 1 }, COUNT)).toBe(false)
    expect(isLastStep({ current: 2, furthest: 2 }, COUNT)).toBe(true)
  })
})

test.describe("issuesToFieldErrors", () => {
  test("joins nested paths with dots", () => {
    expect(
      issuesToFieldErrors([
        { path: ["address", "zip"], message: "Bad zip" },
      ]),
    ).toEqual([{ path: "address.zip", message: "Bad zip" }])
  })

  test("stringifies numeric path segments", () => {
    expect(
      issuesToFieldErrors([{ path: ["tags", 0], message: "Empty" }]),
    ).toEqual([{ path: "tags.0", message: "Empty" }])
  })

  test("keeps only the first issue per path", () => {
    expect(
      issuesToFieldErrors([
        { path: ["email"], message: "Required" },
        { path: ["email"], message: "Invalid email" },
        { path: ["name"], message: "Required" },
      ]),
    ).toEqual([
      { path: "email", message: "Required" },
      { path: "name", message: "Required" },
    ])
  })

  test("returns an empty list when there are no issues", () => {
    expect(issuesToFieldErrors([])).toEqual([])
  })
})
