// Pure step-navigation state machine. No React, no domain knowledge.

export type WizardState = {
  count: number
  index: number
  /** Furthest step index the user has reached; steps beyond are locked. */
  furthest: number
}

export type WizardAction =
  | { type: "next" }
  | { type: "back" }
  | { type: "goTo"; index: number }

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(Math.max(n, lo), hi)

export function initWizard(count: number): WizardState {
  return { count: Math.max(count, 0), index: 0, furthest: 0 }
}

export function isFirst(s: WizardState): boolean {
  return s.index <= 0
}

export function isLast(s: WizardState): boolean {
  return s.index >= s.count - 1
}

export function wizardReducer(
  state: WizardState,
  action: WizardAction,
): WizardState {
  const last = Math.max(state.count - 1, 0)
  switch (action.type) {
    case "next": {
      const index = clamp(state.index + 1, 0, last)
      return { ...state, index, furthest: Math.max(state.furthest, index) }
    }
    case "back":
      return { ...state, index: clamp(state.index - 1, 0, last) }
    case "goTo": {
      if (!Number.isInteger(action.index)) return state
      if (action.index < 0 || action.index > state.furthest) return state
      return { ...state, index: clamp(action.index, 0, last) }
    }
  }
}
