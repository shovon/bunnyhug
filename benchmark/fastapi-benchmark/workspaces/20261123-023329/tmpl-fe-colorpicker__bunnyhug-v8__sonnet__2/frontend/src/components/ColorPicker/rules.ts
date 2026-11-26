export type HexColor = string & { readonly __brand: "HexColor" }

/** Parses "#rgb" or "#rrggbb" (case-insensitive, "#" optional) into canonical "#rrggbb" lowercase. */
export function parseHexColor(input: string): HexColor | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())
  if (!m) return null
  const digits =
    m[1].length === 3
      ? m[1]
          .split("")
          .map((c) => c + c)
          .join("")
      : m[1]
  return `#${digits.toLowerCase()}` as HexColor
}
