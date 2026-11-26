import { expect, test } from "@playwright/test"

import {
  canGoBack,
  canGoNext,
  nextStepIndex,
  previousStepIndex,
  progressPercent,
} from "../src/components/Wizard/wizard-rules"

test.describe("wizard navigation rules", () => {
  test("next and back never leave the step range", () => {
    expect(nextStepIndex(2, 3)).toBe(2)
    expect(previousStepIndex(0, 3)).toBe(0)
    expect(nextStepIndex(0, 3)).toBe(1)
    expect(previousStepIndex(2, 3)).toBe(1)
  })

  test("gates agree with the clamped moves", () => {
    expect(canGoBack(0)).toBe(false)
    expect(canGoNext(2, 3)).toBe(false)
    expect(canGoNext(1, 3)).toBe(true)
  })

  test("progress runs from 0 on the first step to 100 on the last", () => {
    expect(progressPercent(0, 4)).toBe(0)
    expect(progressPercent(3, 4)).toBe(100)
    expect(progressPercent(0, 1)).toBe(100)
  })
})
