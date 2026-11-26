/**
 * Normalizes "#abc", "abc", "#AABBCC" or "aabbcc" to lowercase "#rrggbb".
 * Returns null when the input is not a valid 3- or 6-digit hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())
  if (!match) return null
  const digits = match[1].toLowerCase()
  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((c) => c + c)
          .join("")
      : digits
  return `#${full}`
}
