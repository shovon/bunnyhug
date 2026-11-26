export type HexColor = string & { readonly __brand: "HexColor" }

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/** The single rule for what counts as a valid color: #rgb or #rrggbb (leading # optional). */
export function parseHexColor(input: string): HexColor | null {
  const m = HEX.exec(input.trim())
  if (!m) return null
  const digits = m[1].toLowerCase()
  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((c) => c + c)
          .join("")
      : digits
  return `#${full}` as HexColor
}
