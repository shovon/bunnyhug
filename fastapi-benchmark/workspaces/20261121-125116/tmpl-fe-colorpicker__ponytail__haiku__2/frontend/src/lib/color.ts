const HEX_RE = /^#?([0-9a-f]{6})$/i

// Returns "#rrggbb" (lowercase) for a 6-digit hex string with optional "#", else null.
export function normalizeHex(input: string): string | null {
  const match = HEX_RE.exec(input.trim())
  return match ? `#${match[1].toLowerCase()}` : null
}
