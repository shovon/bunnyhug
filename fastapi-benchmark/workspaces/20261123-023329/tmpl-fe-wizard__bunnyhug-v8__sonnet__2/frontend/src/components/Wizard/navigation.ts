export type Move = "next" | "back"

export type Navigation =
  | { kind: "go"; index: number }
  | { kind: "complete" }
  | { kind: "stay" }

/** The single rule for wizard navigation: back is always allowed (clamped at
 * the first step); next requires the current step to be valid, and on the last
 * step it completes the wizard. */
export function navigate(
  index: number,
  stepCount: number,
  move: Move,
  currentStepValid: boolean,
): Navigation {
  if (move === "back") {
    return index > 0 ? { kind: "go", index: index - 1 } : { kind: "stay" }
  }
  if (!currentStepValid) return { kind: "stay" }
  return index >= stepCount - 1
    ? { kind: "complete" }
    : { kind: "go", index: index + 1 }
}
