const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

// Accepts "#abc", "abc", "#aabbcc", "aabbcc" (any case, surrounding space ok).
// Returns canonical "#rrggbb" lowercase, or null if not a hex color.
export function normalizeHex(input: string): string | null {
  const m = HEX_RE.exec(input.trim())
  if (!m) return null
  const digits = m[1].toLowerCase()
  const full =
    digits.length === 3
      ? digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2]
      : digits
  return `#${full}`
}
