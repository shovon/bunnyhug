const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Parses a hex color (`#rgb`, `rgb`, `#rrggbb`, or `rrggbb`) and returns it in
 * canonical lowercase `#rrggbb` form, or `null` when the input is not a hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (!match) return null

  const digits = match[1].toLowerCase()
  const expanded =
    digits.length === 3
      ? digits
          .split("")
          .map((char) => char + char)
          .join("")
      : digits

  return `#${expanded}`
}

export function isValidHex(input: string): boolean {
  return normalizeHex(input) !== null
}
