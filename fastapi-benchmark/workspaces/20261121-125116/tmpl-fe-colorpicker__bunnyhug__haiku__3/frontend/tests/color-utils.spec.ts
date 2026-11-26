import { expect, test } from "@playwright/test"
import {
  hexToRgb,
  hsvToHex,
  hsvToRgb,
  isHexColor,
  normalizeHex,
  rgbToHsv,
} from "../src/lib/color"

test.describe("normalizeHex", () => {
  test("expands 3-digit hex and lowercases", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc")
  })

  test("accepts 6-digit hex with or without '#'", () => {
    expect(normalizeHex("1A2B3C")).toBe("#1a2b3c")
    expect(normalizeHex("  #1a2b3c  ")).toBe("#1a2b3c")
  })

  test("rejects invalid input", () => {
    expect(normalizeHex("")).toBeNull()
    expect(normalizeHex("#abcd")).toBeNull()
    expect(normalizeHex("#gggggg")).toBeNull()
    expect(normalizeHex("rgb(0,0,0)")).toBeNull()
  })

  test("isHexColor mirrors normalizeHex", () => {
    expect(isHexColor("#fff")).toBe(true)
    expect(isHexColor("#ffff")).toBe(false)
  })
})

test.describe("hexToRgb", () => {
  test("parses channels", () => {
    expect(hexToRgb("#ff8000")).toEqual({ r: 255, g: 128, b: 0 })
  })

  test("throws on invalid hex", () => {
    expect(() => hexToRgb("nope")).toThrow()
  })
})

test.describe("hsv conversions", () => {
  const primaries: Array<[string, { h: number; s: number; v: number }]> = [
    ["#ff0000", { h: 0, s: 1, v: 1 }],
    ["#ffff00", { h: 60, s: 1, v: 1 }],
    ["#00ff00", { h: 120, s: 1, v: 1 }],
    ["#00ffff", { h: 180, s: 1, v: 1 }],
    ["#0000ff", { h: 240, s: 1, v: 1 }],
    ["#ff00ff", { h: 300, s: 1, v: 1 }],
    ["#000000", { h: 0, s: 0, v: 0 }],
    ["#ffffff", { h: 0, s: 0, v: 1 }],
  ]

  for (const [hex, hsv] of primaries) {
    test(`rgbToHsv(${hex}) is ${JSON.stringify(hsv)}`, () => {
      const result = rgbToHsv(hexToRgb(hex))
      expect(result.h).toBeCloseTo(hsv.h, 6)
      expect(result.s).toBeCloseTo(hsv.s, 6)
      expect(result.v).toBeCloseTo(hsv.v, 6)
    })

    test(`hsvToHex(${JSON.stringify(hsv)}) is ${hex}`, () => {
      expect(hsvToHex(hsv)).toBe(hex)
    })
  }

  test("round-trips every 6-digit hex in a sample grid", () => {
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          const rgb = { r, g, b }
          const back = hsvToRgb(rgbToHsv(rgb))
          expect(back).toEqual(rgb)
        }
      }
    }
  })

  test("hue wraps at 360", () => {
    expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe("#ff0000")
    expect(hsvToHex({ h: -120, s: 1, v: 1 })).toBe("#0000ff")
  })

  test("out-of-range saturation and value are clamped", () => {
    expect(hsvToHex({ h: 0, s: 2, v: 5 })).toBe("#ff0000")
    expect(hsvToHex({ h: 0, s: -1, v: -1 })).toBe("#000000")
  })
})
