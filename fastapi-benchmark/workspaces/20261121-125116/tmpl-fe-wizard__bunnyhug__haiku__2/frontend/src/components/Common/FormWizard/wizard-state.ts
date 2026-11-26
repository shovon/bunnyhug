// Pure navigation state for a multi-step wizard. No React, no I/O.
//
// `furthest` is the highest step index the user has been allowed to reach.
// Users may jump back to any step up to `furthest`, but never ahead of it.

export type WizardState = {
  readonly count: number
  readonly current: number
  readonly furthest: number
}

export const createWizard = (count: number): WizardState => {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`Wizard needs at least one step, got ${count}`)
  }
  return { count, current: 0, furthest: 0 }
}

export const isFirstStep = (state: WizardState): boolean => state.current === 0

export const isLastStep = (state: WizardState): boolean =>
  state.current === state.count - 1

export const nextStep = (state: WizardState): WizardState => {
  if (isLastStep(state)) return state
  const current = state.current + 1
  return { ...state, current, furthest: Math.max(state.furthest, current) }
}

export const prevStep = (state: WizardState): WizardState =>
  isFirstStep(state) ? state : { ...state, current: state.current - 1 }

export const canJumpTo = (state: WizardState, index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < state.count && index <= state.furthest

export const jumpTo = (state: WizardState, index: number): WizardState =>
  canJumpTo(state, index) ? { ...state, current: index } : state
