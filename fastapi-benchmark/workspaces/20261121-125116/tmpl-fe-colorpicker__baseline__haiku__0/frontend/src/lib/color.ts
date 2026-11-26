const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Normalizes a hex color string to the canonical `#rrggbb` form (lowercase).
 * Accepts `#rgb`, `rgb`, `#rrggbb`, and `rrggbb`. Returns `null` when the
 * input is not a valid hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (!match) return null

  let digits = match[1].toLowerCase()
  if (digits.length === 3) {
    digits = digits
      .split("")
      .map((char) => char + char)
      .join("")
  }
  return `#${digits}`
}

export const DEFAULT_PRESET_COLORS = [
  "#000000",
  "#ffffff",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
]
