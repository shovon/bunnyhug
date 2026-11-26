// Validation port for wizard steps, plus a zod adapter.
//
// The wizard only depends on the `StepValidator` shape: given the current form
// values, return a list of issues (empty means valid). Zod is one way to build
// one; the wizard never imports zod.

import type { ZodType } from "zod"

export type ValidationIssue = {
  // Dot-separated field path as used by react-hook-form ("" = form-level).
  readonly path: string
  readonly message: string
}

export type StepValidator<V> = (values: V) => readonly ValidationIssue[]

export type FirstInvalidStep = {
  readonly index: number
  readonly issues: readonly ValidationIssue[]
}

// Adapter: wrap a zod schema as a StepValidator.
export const zodValidator =
  (schema: ZodType): StepValidator<unknown> =>
  (values) => {
    const result = schema.safeParse(values)
    if (result.success) return []
    return result.error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    }))
  }

// Run validators in order and report the first step that fails.
// Steps without a validator are treated as valid.
export const findFirstInvalidStep = <V>(
  validators: readonly (StepValidator<V> | undefined)[],
  values: V,
): FirstInvalidStep | null => {
  for (const [index, validate] of validators.entries()) {
    if (!validate) continue
    const issues = validate(values)
    if (issues.length > 0) return { index, issues }
  }
  return null
}
