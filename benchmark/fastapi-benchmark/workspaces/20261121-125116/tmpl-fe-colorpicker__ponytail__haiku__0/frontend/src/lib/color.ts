// Accepts "#RRGGBB" or "RRGGBB" in any case; returns lowercase "#rrggbb" or null.
export function normalizeHex(input: string): string | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(input.trim())
  return match ? `#${match[1].toLowerCase()}` : null
}
