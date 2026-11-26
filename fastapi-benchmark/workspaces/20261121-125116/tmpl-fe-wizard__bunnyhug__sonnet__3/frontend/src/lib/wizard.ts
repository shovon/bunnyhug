// Pure, framework-free state machine for linear step navigation.

export type WizardState = {
  readonly count: number
  readonly index: number
  /** Furthest step index the user has legitimately reached. */
  readonly furthest: number
}

export function initWizard(count: number): WizardState {
  return { count: Math.max(0, count), index: 0, furthest: 0 }
}

export function isFirst(s: WizardState): boolean {
  return s.index <= 0
}

export function isLast(s: WizardState): boolean {
  return s.index >= s.count - 1
}

export function next(s: WizardState): WizardState {
  if (isLast(s)) return s
  const index = s.index + 1
  return { ...s, index, furthest: Math.max(s.furthest, index) }
}

export function back(s: WizardState): WizardState {
  return isFirst(s) ? s : { ...s, index: s.index - 1 }
}

/** Jump to a step; forward jumps beyond the furthest reached step are ignored. */
export function goTo(s: WizardState, target: number): WizardState {
  if (!Number.isInteger(target) || target < 0 || target > s.furthest) return s
  if (target >= s.count) return s
  return { ...s, index: target }
}
