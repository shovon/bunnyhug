/**
 * Normalizes a user-entered color string to a lowercase `#rrggbb` hex value.
 * Accepts `#rgb`, `rgb`, `#rrggbb` and `rrggbb` (case-insensitive).
 * Returns `null` when the input is not a valid hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())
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

/** Returns true when `input` is a valid hex color in any accepted form. */
export function isValidHex(input: string): boolean {
  return normalizeHex(input) !== null
}
