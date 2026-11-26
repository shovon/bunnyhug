// Pure-logic tests for the FormWizard slice. These never touch `page`, so they
// run without a browser or a backend.
import { expect, test } from "@playwright/test"
import { z } from "zod"

import {
  findFirstInvalidStep,
  type StepValidator,
  zodValidator,
} from "../src/components/Common/FormWizard/validation"
import {
  canJumpTo,
  createWizard,
  isFirstStep,
  isLastStep,
  jumpTo,
  nextStep,
  prevStep,
} from "../src/components/Common/FormWizard/wizard-state"

test.describe("wizard navigation", () => {
  test("starts on the first step with nothing beyond it reached", () => {
    const w = createWizard(3)
    expect(w.current).toBe(0)
    expect(w.furthest).toBe(0)
    expect(isFirstStep(w)).toBe(true)
    expect(isLastStep(w)).toBe(false)
  })

  test("rejects an empty wizard", () => {
    expect(() => createWizard(0)).toThrow(RangeError)
  })

  test("nextStep advances and tracks the furthest step reached", () => {
    let w = createWizard(3)
    w = nextStep(w)
    expect(w.current).toBe(1)
    expect(w.furthest).toBe(1)
    w = prevStep(w)
    expect(w.current).toBe(0)
    expect(w.furthest).toBe(1)
  })

  test("nextStep is a no-op on the last step", () => {
    let w = createWizard(2)
    w = nextStep(w)
    expect(isLastStep(w)).toBe(true)
    expect(nextStep(w)).toBe(w)
  })

  test("prevStep is a no-op on the first step", () => {
    const w = createWizard(2)
    expect(prevStep(w)).toBe(w)
  })

  test("jumpTo allows revisiting reached steps but not ones ahead", () => {
    let w = createWizard(4)
    w = nextStep(nextStep(w)) // current 2, furthest 2
    expect(canJumpTo(w, 0)).toBe(true)
    expect(canJumpTo(w, 2)).toBe(true)
    expect(canJumpTo(w, 3)).toBe(false)
    expect(jumpTo(w, 3)).toBe(w)
    expect(jumpTo(w, 1).current).toBe(1)
  })

  test("jumpTo rejects out-of-range and non-integer indices", () => {
    const w = createWizard(2)
    expect(canJumpTo(w, -1)).toBe(false)
    expect(canJumpTo(w, 2)).toBe(false)
    expect(canJumpTo(w, 0.5)).toBe(false)
  })
})

type Values = { name: string; email: string }

const nameValidator: StepValidator<Values> = zodValidator(
  z.object({ name: z.string().min(1, { message: "Name is required" }) }),
)
const emailValidator: StepValidator<Values> = zodValidator(
  z.object({ email: z.string().email({ message: "Invalid email" }) }),
)

test.describe("step validation", () => {
  test("zodValidator returns no issues for valid values", () => {
    expect(nameValidator({ name: "Ada", email: "" })).toEqual([])
  })

  test("zodValidator maps zod issues to dot-path field issues", () => {
    expect(nameValidator({ name: "", email: "" })).toEqual([
      { path: "name", message: "Name is required" },
    ])
  })

  test("findFirstInvalidStep returns null when every step passes", () => {
    const values = { name: "Ada", email: "ada@example.com" }
    expect(findFirstInvalidStep([nameValidator, emailValidator], values)).toBeNull()
  })

  test("findFirstInvalidStep reports the earliest failing step", () => {
    const result = findFirstInvalidStep([nameValidator, emailValidator], {
      name: "",
      email: "not-an-email",
    })
    expect(result?.index).toBe(0)
    expect(result?.issues[0]?.path).toBe("name")
  })

  test("findFirstInvalidStep skips steps without a validator", () => {
    const result = findFirstInvalidStep<Values>(
      [undefined, emailValidator],
      { name: "", email: "bad" },
    )
    expect(result?.index).toBe(1)
  })

  test("findFirstInvalidStep returns null for an empty step list", () => {
    expect(findFirstInvalidStep<Values>([], { name: "", email: "" })).toBeNull()
  })
})
