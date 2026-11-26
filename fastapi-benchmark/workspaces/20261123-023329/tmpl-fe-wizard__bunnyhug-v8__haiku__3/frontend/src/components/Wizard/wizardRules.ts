// Pure navigation rules for the multi-step wizard. No React, no I/O.

export const clampStep = (index: number, stepCount: number): number =>
  Math.min(Math.max(index, 0), Math.max(stepCount - 1, 0))

export const nextStepIndex = (current: number, stepCount: number): number =>
  clampStep(current + 1, stepCount)

export const previousStepIndex = (current: number, stepCount: number): number =>
  clampStep(current - 1, stepCount)

export const isLastStep = (current: number, stepCount: number): boolean =>
  current >= stepCount - 1

export const progressPercent = (current: number, stepCount: number): number =>
  stepCount <= 1 ? 100 : Math.round((clampStep(current, stepCount) / (stepCount - 1)) * 100)
