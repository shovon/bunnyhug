// Pure color conversions. No React, no I/O.

export type RGB = { r: number; g: number; b: number }
// h in degrees [0, 360); s and v in [0, 1]
export type HSV = { h: number; s: number; v: number }

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Parses "#rgb", "rgb", "#rrggbb" or "rrggbb". Returns null when malformed. */
export function parseHex(input: string): RGB | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (!match) return null

  let digits = match[1].toLowerCase()
  if (digits.length === 3) {
    digits = digits
      .split("")
      .map((c) => c + c)
      .join("")
  }

  const n = Number.parseInt(digits, 16)
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff }
}

/** Formats RGB channels as lowercase "#rrggbb". Channels are rounded and clamped. */
export function formatHex({ r, g, b }: RGB): string {
  return (
    "#" +
    [r, g, b]
      .map((channel) =>
        clamp(Math.round(channel), 0, 255).toString(16).padStart(2, "0")
      )
      .join("")
  )
}

/** Canonical "#rrggbb" for any accepted hex input, or null when malformed. */
export function normalizeHex(input: string): string | null {
  const rgb = parseHex(input)
  return rgb ? formatHex(rgb) : null
}

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const delta = max - min

  let h = 0
  if (delta !== 0) {
    if (max === rn) h = ((gn - bn) / delta) % 6
    else if (max === gn) h = (bn - rn) / delta + 2
    else h = (rn - gn) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }

  return { h, s: max === 0 ? 0 : delta / max, v: max }
}

export function hsvToRgb({ h, s, v }: HSV): RGB {
  const hue = ((h % 360) + 360) % 360
  const sat = clamp(s, 0, 1)
  const val = clamp(v, 0, 1)

  const chroma = val * sat
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = val - chroma

  let rp = 0
  let gp = 0
  let bp = 0
  if (hue < 60) [rp, gp, bp] = [chroma, x, 0]
  else if (hue < 120) [rp, gp, bp] = [x, chroma, 0]
  else if (hue < 180) [rp, gp, bp] = [0, chroma, x]
  else if (hue < 240) [rp, gp, bp] = [0, x, chroma]
  else if (hue < 300) [rp, gp, bp] = [x, 0, chroma]
  else [rp, gp, bp] = [chroma, 0, x]

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  }
}
