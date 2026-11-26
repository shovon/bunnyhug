import { expect, test } from "@playwright/test"

import {
  formatHex,
  hsvToRgb,
  normalizeHex,
  parseHex,
  rgbToHsv,
} from "../src/lib/color"

test.describe("parseHex", () => {
  test("parses 6-digit hex with and without #", () => {
    expect(parseHex("#ff8000")).toEqual({ r: 255, g: 128, b: 0 })
    expect(parseHex("00ff7f")).toEqual({ r: 0, g: 255, b: 127 })
  })

  test("expands 3-digit shorthand", () => {
    expect(parseHex("#f80")).toEqual({ r: 255, g: 136, b: 0 })
  })

  test("is case-insensitive and trims whitespace", () => {
    expect(parseHex("  #ABCDEF ")).toEqual({ r: 171, g: 205, b: 239 })
  })

  test("rejects malformed input", () => {
    for (const bad of ["", "#", "#12", "#12345", "#1234567", "#gggggg", "rgb(1,2,3)"]) {
      expect(parseHex(bad), bad).toBeNull()
    }
  })
})

test.describe("normalizeHex", () => {
  test("returns canonical lowercase #rrggbb", () => {
    expect(normalizeHex("F80")).toBe("#ff8800")
    expect(normalizeHex("#AABBCC")).toBe("#aabbcc")
  })

  test("returns null for invalid input", () => {
    expect(normalizeHex("nope")).toBeNull()
  })
})

test.describe("formatHex", () => {
  test("pads channels and clamps/rounds out-of-range values", () => {
    expect(formatHex({ r: 0, g: 1, b: 15 })).toBe("#00010f")
    expect(formatHex({ r: 300, g: -5, b: 127.6 })).toBe("#ff0080")
  })
})

test.describe("rgbToHsv / hsvToRgb", () => {
  test("primary colors map to known hues", () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 1, v: 1 })
    expect(rgbToHsv({ r: 0, g: 255, b: 0 }).h).toBeCloseTo(120)
    expect(rgbToHsv({ r: 0, g: 0, b: 255 }).h).toBeCloseTo(240)
  })

  test("greys have zero saturation and hue", () => {
    expect(rgbToHsv({ r: 128, g: 128, b: 128 })).toMatchObject({ h: 0, s: 0 })
  })

  test("hue wraps negative values into [0, 360)", () => {
    // Magenta-ish red-blue: max is red, green < blue => negative raw hue before wrap
    const hsv = rgbToHsv({ r: 255, g: 0, b: 128 })
    expect(hsv.h).toBeGreaterThanOrEqual(0)
    expect(hsv.h).toBeLessThan(360)
  })

  test("round-trips every hex on a coarse grid", () => {
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          const rgb = { r, g, b }
          expect(hsvToRgb(rgbToHsv(rgb))).toEqual(rgb)
        }
      }
    }
  })

  test("hsvToRgb handles hue wrap at 360", () => {
    expect(hsvToRgb({ h: 360, s: 1, v: 1 })).toEqual({ r: 255, g: 0, b: 0 })
    expect(hsvToRgb({ h: -120, s: 1, v: 1 })).toEqual({ r: 0, g: 0, b: 255 })
  })
})
