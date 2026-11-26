export interface RGB {
  r: number
  g: number
  b: number
}

/** Hue in [0, 360), saturation and value in [0, 1]. */
export interface HSV {
  h: number
  s: number
  v: number
}

export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n))

/**
 * Parses `#rgb`, `#rrggbb` (with or without the leading `#`) and returns a
 * normalized lowercase `#rrggbb` string, or `null` if the input is invalid.
 */
export function normalizeHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, "").toLowerCase()
  if (/^[0-9a-f]{3}$/.test(raw)) {
    return `#${raw
      .split("")
      .map((c) => c + c)
      .join("")}`
  }
  if (/^[0-9a-f]{6}$/.test(raw)) {
    return `#${raw}`
  }
  return null
}

export function hexToRgb(hex: string): RGB | null {
  const normalized = normalizeHex(hex)
  if (!normalized) return null
  const n = Number.parseInt(normalized.slice(1), 16)
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff }
}

export function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (c: number) =>
    Math.round(clamp(c, 0, 255)).toString(16).padStart(2, "0")
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min

  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }

  return { h, s: max === 0 ? 0 : d / max, v: max }
}

export function hsvToRgb({ h, s, v }: HSV): RGB {
  const hue = ((h % 360) + 360) % 360
  const f = (n: number) => {
    const k = (n + hue / 60) % 6
    return v - v * s * Math.max(Math.min(k, 4 - k, 1), 0)
  }
  return {
    r: Math.round(f(5) * 255),
    g: Math.round(f(3) * 255),
    b: Math.round(f(1) * 255),
  }
}

export function hexToHsv(hex: string): HSV | null {
  const rgb = hexToRgb(hex)
  return rgb ? rgbToHsv(rgb) : null
}

export function hsvToHex(hsv: HSV): string {
  return rgbToHex(hsvToRgb(hsv))
}

/** Returns a foreground color (black or white) readable on the given color. */
export function getContrastColor(hex: string): "#000000" | "#ffffff" {
  const rgb = hexToRgb(hex)
  if (!rgb) return "#000000"
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b)
  return luminance > 0.179 ? "#000000" : "#ffffff"
}
