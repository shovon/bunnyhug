import { expect, test } from "@playwright/test"

import { normalizeHexColor } from "../src/lib/color"

test.describe("normalizeHexColor", () => {
  test("expands 3-digit hex to 6-digit lowercase", () => {
    expect(normalizeHexColor("#ABC")).toBe("#aabbcc")
    expect(normalizeHexColor("f0a")).toBe("#ff00aa")
  })

  test("accepts 6-digit hex with or without #", () => {
    expect(normalizeHexColor("#3B82F6")).toBe("#3b82f6")
    expect(normalizeHexColor("3b82f6")).toBe("#3b82f6")
  })

  test("trims surrounding whitespace", () => {
    expect(normalizeHexColor("  #000000 ")).toBe("#000000")
  })

  test("rejects invalid input", () => {
    expect(normalizeHexColor("")).toBeNull()
    expect(normalizeHexColor("#12")).toBeNull()
    expect(normalizeHexColor("#12345")).toBeNull()
    expect(normalizeHexColor("#1234567")).toBeNull()
    expect(normalizeHexColor("#ggg")).toBeNull()
    expect(normalizeHexColor("rgb(0,0,0)")).toBeNull()
  })
})
