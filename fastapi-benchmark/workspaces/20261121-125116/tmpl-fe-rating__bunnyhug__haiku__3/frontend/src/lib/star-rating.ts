// Pure rating rules for the StarRating component. No React, no DOM, no I/O.

export const DEFAULT_MAX_RATING = 5

/**
 * Coerces an arbitrary number into a valid rating in [0, max].
 * 0 means "unrated". NaN becomes 0; fractions are rounded to the nearest star.
 */
export function clampRating(value: number, max: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(Math.max(Math.round(value), 0), max)
}

/**
 * Maps a keyboard key to the rating it should select, or null if the key
 * is not a rating key. Once a rating exists it never drops back to 0 via
 * the keyboard, so the result is always within [1, max].
 */
export function nextRatingForKey(
  current: number,
  key: string,
  max: number
): number | null {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(Math.max(current + 1, 1), max)
    case "ArrowLeft":
    case "ArrowDown":
      return Math.min(Math.max(current - 1, 1), max)
    case "Home":
      return 1
    case "End":
      return max
    default:
      return null
  }
}
