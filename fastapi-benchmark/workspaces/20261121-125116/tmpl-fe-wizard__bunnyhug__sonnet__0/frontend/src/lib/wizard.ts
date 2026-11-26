// Pure, framework-free state for a linear multi-step flow.

export type WizardState = {
  index: number
  count: number
}

export type WizardAction = { type: "next" } | { type: "back" } | { type: "goto"; index: number }

export const initialWizard = (count: number, index = 0): WizardState => ({
  count,
  index: clamp(index, 0, Math.max(count - 1, 0)),
})

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case "next":
      return { ...state, index: clamp(state.index + 1, 0, last(state)) }
    case "back":
      return { ...state, index: clamp(state.index - 1, 0, last(state)) }
    case "goto":
      return { ...state, index: clamp(action.index, 0, last(state)) }
  }
}

export const isFirst = (s: WizardState) => s.index <= 0
export const isLast = (s: WizardState) => s.index >= last(s)

const last = (s: WizardState) => Math.max(s.count - 1, 0)
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi)
