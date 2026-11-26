// Pure navigation rules for the wizard: indices are always clamped to [0, count - 1].

export const clampStep = (index: number, count: number): number =>
  Math.max(0, Math.min(index, count - 1))

export const nextStep = (index: number, count: number): number =>
  clampStep(index + 1, count)

export const prevStep = (index: number, count: number): number =>
  clampStep(index - 1, count)

export const isLastStep = (index: number, count: number): boolean =>
  index >= count - 1

export const isFirstStep = (index: number): boolean => index <= 0
