/** Pure hex color helpers. No domain knowledge, no I/O. */

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Normalizes "#abc", "abc", "#AABBCC" to lowercase "#aabbcc".
 * Returns null when the input is not a valid 3 or 6 digit hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = HEX_RE.exec(input.trim())
  if (!match) return null
  let digits = match[1].toLowerCase()
  if (digits.length === 3) {
    digits = digits
      .split("")
      .map((c) => c + c)
      .join("")
  }
  return `#${digits}`
}
