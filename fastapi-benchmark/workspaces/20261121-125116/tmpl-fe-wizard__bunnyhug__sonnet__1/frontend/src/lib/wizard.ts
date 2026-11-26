// Pure, domain-free step navigation. No I/O, no React.

export type WizardState = { index: number; count: number }

export const initWizard = (count: number, index = 0): WizardState => ({
  count,
  index: clamp(index, count),
})

const clamp = (index: number, count: number): number =>
  Math.max(0, Math.min(index, Math.max(count - 1, 0)))

export const goTo = (s: WizardState, index: number): WizardState => ({
  ...s,
  index: clamp(index, s.count),
})

export const next = (s: WizardState): WizardState => goTo(s, s.index + 1)

export const back = (s: WizardState): WizardState => goTo(s, s.index - 1)

export const isFirst = (s: WizardState): boolean => s.index <= 0

export const isLast = (s: WizardState): boolean => s.index >= s.count - 1
