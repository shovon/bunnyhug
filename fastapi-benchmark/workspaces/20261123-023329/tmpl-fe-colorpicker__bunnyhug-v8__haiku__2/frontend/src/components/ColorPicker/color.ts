// Pure color rules. The only place hex parsing is defined.

/** A normalized `#rrggbb` color (lowercase). Only `parseHex` produces one. */
export type HexColor = string & { readonly __brand: "HexColor" }

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Parses `#rgb`, `#rrggbb`, `rgb` or `rrggbb` (case-insensitive, surrounding
 * whitespace allowed) into a normalized `#rrggbb`. Returns `null` otherwise.
 */
export function parseHex(input: string): HexColor | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (match === null) return null
  const digits = match[1].toLowerCase()
  const full = digits.length === 3 ? digits.replace(/./g, (c) => c + c) : digits
  return `#${full}` as HexColor
}
