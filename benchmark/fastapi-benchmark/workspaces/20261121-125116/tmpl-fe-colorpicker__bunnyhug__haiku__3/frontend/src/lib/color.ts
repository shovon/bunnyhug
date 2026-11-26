// Pure color math. No I/O, no framework dependencies.

export interface RGB {
  r: number // 0..255
  g: number // 0..255
  b: number // 0..255
}

export interface HSV {
  h: number // 0..360
  s: number // 0..1
  v: number // 0..1
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/** Returns true if the string is a 3- or 6-digit hex color, with an optional leading '#'. */
export function isHexColor(input: string): boolean {
  return HEX_PATTERN.test(input.trim())
}

/**
 * Normalizes a hex color to lowercase `#rrggbb`.
 * Returns null when the input is not a valid 3- or 6-digit hex color.
 */
export function normalizeHex(input: string): string | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (!match) return null
  let digits = match[1].toLowerCase()
  if (digits.length === 3) {
    digits = digits
      .split("")
      .map((c) => c + c)
      .join("")
  }
  return `#${digits}`
}

export function hexToRgb(hex: string): RGB {
  const normalized = normalizeHex(hex)
  if (normalized === null) {
    throw new Error(`Invalid hex color: ${hex}`)
  }
  const n = Number.parseInt(normalized.slice(1), 16)
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff }
}

export function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (channel: number) =>
    Math.round(clamp(channel, 0, 255))
      .toString(16)
      .padStart(2, "0")
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const rn = clamp(r, 0, 255) / 255
  const gn = clamp(g, 0, 255) / 255
  const bn = clamp(b, 0, 255) / 255

  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const delta = max - min

  let h = 0
  if (delta !== 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6)
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2)
    } else {
      h = 60 * ((rn - gn) / delta + 4)
    }
  }
  if (h < 0) h += 360

  const s = max === 0 ? 0 : delta / max
  return { h, s, v: max }
}

export function hsvToRgb({ h, s, v }: HSV): RGB {
  const sat = clamp(s, 0, 1)
  const val = clamp(v, 0, 1)
  const hue = ((h % 360) + 360) % 360

  const c = val * sat
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = val - c

  let r1 = 0
  let g1 = 0
  let b1 = 0
  if (hue < 60) {
    r1 = c
    g1 = x
  } else if (hue < 120) {
    r1 = x
    g1 = c
  } else if (hue < 180) {
    g1 = c
    b1 = x
  } else if (hue < 240) {
    g1 = x
    b1 = c
  } else if (hue < 300) {
    r1 = x
    b1 = c
  } else {
    r1 = c
    b1 = x
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  }
}

export function hsvToHex(hsv: HSV): string {
  return rgbToHex(hsvToRgb(hsv))
}
