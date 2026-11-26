/** Pure navigation rules for the form wizard. */

export type Direction = "next" | "back"

/** Clamp-free step transition: returns the new index, or null if the move is not allowed. */
export function move(
  current: number,
  stepCount: number,
  direction: Direction,
  stepIsValid: boolean,
): number | null {
  if (direction === "back") return current > 0 ? current - 1 : null
  if (!stepIsValid) return null
  return current < stepCount - 1 ? current + 1 : null
}

export const isLastStep = (current: number, stepCount: number): boolean =>
  current === stepCount - 1
