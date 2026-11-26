// Pure navigation rules for FormWizard. No React, no I/O.

/** Keeps a step index inside [0, count - 1]. Returns 0 when there are no steps. */
export function clampStep(index: number, count: number): number {
  if (count <= 0) return 0
  return Math.min(Math.max(index, 0), count - 1)
}

/** Back is available from every step except the first. */
export function canGoBack(current: number): boolean {
  return current > 0
}

/** The last step is the one whose forward action completes the wizard. */
export function isLastStep(current: number, count: number): boolean {
  return count > 0 && current === count - 1
}
