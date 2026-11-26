import { expect, test } from "@playwright/test"
import { parseHex } from "../src/components/ColorPicker/color"

test.describe("parseHex", () => {
  test("normalizes valid hex input to lowercase #rrggbb", () => {
    expect(parseHex("#FFF")).toBe("#ffffff")
    expect(parseHex("abc")).toBe("#aabbcc")
    expect(parseHex("  #1A2B3C  ")).toBe("#1a2b3c")
  })

  test("rejects anything that is not 3 or 6 hex digits", () => {
    for (const bad of ["", "#", "#ff", "#fffff", "#fffffff", "#ggg", "red"]) {
      expect(parseHex(bad)).toBeNull()
    }
  })
})
