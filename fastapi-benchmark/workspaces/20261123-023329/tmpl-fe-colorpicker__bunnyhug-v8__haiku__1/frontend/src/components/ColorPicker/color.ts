// Pure color rules for the ColorPicker slice. No React, no I/O.

/** A color normalised to lowercase `#rrggbb`. Only `parseHex` produces one. */
export type Hex = string & { readonly __brand: "Hex" }

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Parses user input such as `#abc`, `abc`, `#AABBCC` or `  #aabbcc  `
 * into a normalised `#rrggbb` value. Returns `null` for anything else.
 */
export function parseHex(input: string): Hex | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (match === null) return null

  const digits = match[1].toLowerCase()
  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((c) => c + c)
          .join("")
      : digits

  return `#${full}` as Hex
}
