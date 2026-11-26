import { expect, test } from "@playwright/test"

import { normalizeHex } from "../src/lib/color"

test.describe("normalizeHex", () => {
  test("accepts 6-digit hex and lowercases it", () => {
    expect(normalizeHex("#FF8800")).toBe("#ff8800")
    expect(normalizeHex("ff8800")).toBe("#ff8800")
  })

  test("expands 3-digit hex", () => {
    expect(normalizeHex("#abc")).toBe("#aabbcc")
    expect(normalizeHex("F0A")).toBe("#ff00aa")
  })

  test("trims surrounding whitespace", () => {
    expect(normalizeHex("  #123456 ")).toBe("#123456")
  })

  test("rejects everything else", () => {
    for (const bad of ["", "#", "#12", "#1234", "#12345g", "red", "#1234567"]) {
      expect(normalizeHex(bad)).toBeNull()
    }
  })
})
