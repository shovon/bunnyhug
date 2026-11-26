/** Pure navigation rules for a wizard with `count` steps (indexes 0..count-1). */

export const nextStep = (current: number, count: number): number =>
  Math.min(current + 1, count - 1)

export const prevStep = (current: number): number => Math.max(current - 1, 0)

export const isLastStep = (current: number, count: number): boolean =>
  current >= count - 1

export const isFirstStep = (current: number): boolean => current <= 0
