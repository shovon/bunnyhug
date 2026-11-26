// Pure step-navigation model for the multi-step wizard.
// No React, no I/O: every transition is a function from state to state.

export type WizardState = {
  readonly current: number
  readonly count: number
}

export type WizardAction =
  | { type: "next" }
  | { type: "back" }
  | { type: "goTo"; index: number }

export const createWizardState = (count: number): WizardState => {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`Wizard needs at least one step, got ${count}`)
  }
  return { current: 0, count }
}

export const isFirstStep = (state: WizardState): boolean => state.current === 0

export const isLastStep = (state: WizardState): boolean =>
  state.current === state.count - 1

// Transitions clamp at the ends: moving past the last step or before the
// first returns the state unchanged rather than throwing.
export const next = (state: WizardState): WizardState =>
  isLastStep(state) ? state : { ...state, current: state.current + 1 }

export const back = (state: WizardState): WizardState =>
  isFirstStep(state) ? state : { ...state, current: state.current - 1 }

export const goTo = (state: WizardState, index: number): WizardState =>
  Number.isInteger(index) && index >= 0 && index < state.count
    ? { ...state, current: index }
    : state

export const wizardReducer = (
  state: WizardState,
  action: WizardAction,
): WizardState => {
  switch (action.type) {
    case "next":
      return next(state)
    case "back":
      return back(state)
    case "goTo":
      return goTo(state, action.index)
  }
}
