// Pure color rules for the ColorPicker. No React, no DOM.

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Parses a user-entered hex color ("#abc", "abc", "#AABBCC") into the
 * canonical lowercase "#rrggbb" form. Returns null when the input is not a hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (!match) return null

  const digits = match[1].toLowerCase()
  const full =
    digits.length === 3
      ? Array.from(digits, (c) => c + c).join("")
      : digits

  return `#${full}`
}

export const DEFAULT_PRESETS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#000000",
  "#ffffff",
] as const
