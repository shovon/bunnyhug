const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Normalizes a hex color string to the canonical `#rrggbb` lowercase form.
 * Accepts `#rgb`, `rgb`, `#rrggbb` and `rrggbb` (case-insensitive, surrounding
 * whitespace ignored). Returns `null` when the input is not a valid hex color.
 */
export function normalizeHexColor(input: string): string | null {
  const match = HEX_PATTERN.exec(input.trim())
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
