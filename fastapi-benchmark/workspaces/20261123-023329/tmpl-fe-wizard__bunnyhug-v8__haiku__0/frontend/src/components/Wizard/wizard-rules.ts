// Pure navigation rules for the multi-step form wizard.
// No React, no I/O: every decision about which step comes next lives here.

export const canGoBack = (index: number): boolean => index > 0

export const canGoNext = (index: number, count: number): boolean =>
  index < count - 1

export const isLastStep = (index: number, count: number): boolean =>
  index === count - 1

export const nextStepIndex = (index: number, count: number): number =>
  canGoNext(index, count) ? index + 1 : index

export const previousStepIndex = (index: number, count: number): number =>
  canGoBack(index) ? index - 1 : index

// 0 on the first step, 100 on the last; a single-step wizard is already done.
export const progressPercent = (index: number, count: number): number => {
  if (count <= 1) return 100
  return Math.round((index / (count - 1)) * 100)
}
