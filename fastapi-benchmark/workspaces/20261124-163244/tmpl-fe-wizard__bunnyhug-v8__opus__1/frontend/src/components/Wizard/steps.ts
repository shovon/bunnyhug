// Pure step-navigation rules for the wizard. No React, no form library.

/** Clamp a step index into [0, count - 1]. */
export const clampStep = (index: number, count: number): number =>
  Math.min(Math.max(index, 0), Math.max(count - 1, 0))

export const isLastStep = (index: number, count: number): boolean =>
  index >= count - 1

/** Users may jump directly only to steps they have already passed. */
export const canJumpTo = (target: number, current: number): boolean =>
  target < current

/** Index of the first step owning a field that fails `hasError`, or -1. */
export const firstStepWithError = <F>(
  steps: readonly { fields: readonly F[] }[],
  hasError: (field: F) => boolean,
): number => steps.findIndex((step) => step.fields.some(hasError))
