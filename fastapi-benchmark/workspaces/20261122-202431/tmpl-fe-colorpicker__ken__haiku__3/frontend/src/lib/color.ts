const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

// Returns "#rrggbb" (lowercase, 3-digit form expanded) or null if not a hex color.
export function normalizeHex(input: string): string | null {
  const m = HEX_RE.exec(input.trim())
  if (!m) return null
  let digits = m[1].toLowerCase()
  if (digits.length === 3) {
    digits = digits
      .split("")
      .map((c) => c + c)
      .join("")
  }
  return `#${digits}`
}
