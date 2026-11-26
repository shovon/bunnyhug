// Pure, framework-free wizard domain logic. No React, no I/O.

export type WizardState = {
  readonly current: number
  // Highest step index the user has reached so far. Steps up to and including
  // this index may be revisited directly; later steps may not.
  readonly furthest: number
}

export type WizardAction =
  | { type: "next"; count: number }
  | { type: "back" }
  | { type: "goTo"; index: number; count: number }

export const initialWizardState: WizardState = { current: 0, furthest: 0 }

export function isReachable(
  index: number,
  furthest: number,
  count: number,
): boolean {
  return (
    Number.isInteger(index) &&
    index >= 0 &&
    index <= Math.min(furthest, count - 1)
  )
}

export function isLastStep(state: WizardState, count: number): boolean {
  return state.current >= count - 1
}

export function wizardReducer(
  state: WizardState,
  action: WizardAction,
): WizardState {
  switch (action.type) {
    case "next": {
      if (isLastStep(state, action.count)) return state
      const current = state.current + 1
      return { current, furthest: Math.max(state.furthest, current) }
    }
    case "back": {
      if (state.current <= 0) return state
      return { ...state, current: state.current - 1 }
    }
    case "goTo": {
      if (!isReachable(action.index, state.furthest, action.count)) return state
      return { ...state, current: action.index }
    }
  }
}

export type ValidationIssue = {
  readonly path: readonly PropertyKey[]
  readonly message: string
}

export type FieldError = { readonly path: string; readonly message: string }

// Converts zod-style issues into field errors keyed by dotted path.
// Only the first issue per path is kept, matching how forms display errors.
export function issuesToFieldErrors(
  issues: readonly ValidationIssue[],
): FieldError[] {
  const seen = new Set<string>()
  const errors: FieldError[] = []
  for (const issue of issues) {
    const path = issue.path.map(String).join(".")
    if (seen.has(path)) continue
    seen.add(path)
    errors.push({ path, message: issue.message })
  }
  return errors
}
