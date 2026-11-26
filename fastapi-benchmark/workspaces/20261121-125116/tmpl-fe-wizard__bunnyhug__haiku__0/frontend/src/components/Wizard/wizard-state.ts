// Pure navigation state for a multi-step wizard. No React, no I/O.
// Every function returns a new state; inputs are never mutated.

export type WizardState = {
  readonly current: number
  readonly total: number
  // Highest step index the user has reached. Steps up to here may be
  // revisited from the step indicator; steps beyond it may not.
  readonly furthest: number
}

export const createWizard = (total: number): WizardState => {
  if (!Number.isInteger(total) || total < 1) {
    throw new RangeError(`Wizard needs at least 1 step, got ${total}`)
  }
  return { current: 0, total, furthest: 0 }
}

export const isFirst = (s: WizardState): boolean => s.current === 0

export const isLast = (s: WizardState): boolean => s.current === s.total - 1

export const canGoNext = (s: WizardState): boolean => !isLast(s)

export const canGoBack = (s: WizardState): boolean => !isFirst(s)

export const next = (s: WizardState): WizardState => {
  if (!canGoNext(s)) return s
  const current = s.current + 1
  return { ...s, current, furthest: Math.max(s.furthest, current) }
}

export const back = (s: WizardState): WizardState => {
  if (!canGoBack(s)) return s
  return { ...s, current: s.current - 1 }
}

// Jump to an already-reached step. Out-of-range or not-yet-reached targets
// are ignored, so callers cannot skip ahead past unvalidated steps.
export const goTo = (s: WizardState, index: number): WizardState => {
  if (!Number.isInteger(index) || index < 0 || index > s.furthest) return s
  return { ...s, current: index }
}

export const isReachable = (s: WizardState, index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index <= s.furthest

export const progressFraction = (s: WizardState): number =>
  (s.current + 1) / s.total
