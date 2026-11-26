import { format, isValid } from "date-fns"
import type { Matcher } from "react-day-picker"

export const DEFAULT_DATE_FORMAT = "PPP"

/** Formats a date for display, or returns `undefined` when there is no valid date. */
export function formatDate(
  date: Date | undefined,
  pattern: string = DEFAULT_DATE_FORMAT
): string | undefined {
  if (!date || !isValid(date)) return undefined
  return format(date, pattern)
}

/**
 * Converts an optional min/max bound into react-day-picker matchers.
 * Bounds are inclusive: days strictly before `min` and strictly after `max` are disabled.
 */
export function buildDisabledMatchers(bounds: {
  min?: Date
  max?: Date
}): Matcher[] {
  const matchers: Matcher[] = []
  if (bounds.min) matchers.push({ before: bounds.min })
  if (bounds.max) matchers.push({ after: bounds.max })
  return matchers
}
