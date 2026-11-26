export type HexColor = string & { readonly __brand: "HexColor" }

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/** The one rule for what a valid color is: #rgb or #rrggbb (# optional). Returns lowercase #rrggbb. */
export function parseHex(input: string): HexColor | null {
  const m = HEX.exec(input.trim())
  if (!m) return null
  const digits = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]
  return `#${digits.toLowerCase()}` as HexColor
}
