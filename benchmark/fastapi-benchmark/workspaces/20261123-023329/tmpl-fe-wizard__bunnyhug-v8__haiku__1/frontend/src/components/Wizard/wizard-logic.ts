import type { ReactNode } from "react"
import type { FieldPath, FieldValues } from "react-hook-form"

/**
 * One page of a wizard. `fields` groups the form fields shown on this page so
 * that only those are validated when the user presses Next. The validation
 * rules themselves live in the form's schema, not here.
 */
export type WizardStep<TValues extends FieldValues> = {
  id: string
  title: string
  fields: readonly FieldPath<TValues>[]
  render: () => ReactNode
}

/** Keeps a step index inside [0, count - 1]. An empty wizard maps to 0. */
export const clampStep = (index: number, count: number): number =>
  Math.min(Math.max(index, 0), Math.max(count - 1, 0))

export const isLastStep = (index: number, count: number): boolean =>
  index >= count - 1

/** Fraction of steps completed before the current one, in [0, 1]. */
export const stepProgress = (index: number, count: number): number =>
  count <= 1 ? 1 : clampStep(index, count) / (count - 1)

/**
 * Index of the first step that owns a field with an error, or -1 if none do.
 * Used to send the user back to the page that needs fixing on submit.
 */
export function firstStepWithError<TName>(
  steps: readonly { readonly fields: readonly TName[] }[],
  hasError: (name: TName) => boolean
): number {
  return steps.findIndex((step) => step.fields.some((name) => hasError(name)))
}
