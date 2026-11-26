import { expect, test } from "@playwright/test"

import { normalizeHex } from "../src/components/Common/color"

test.describe("normalizeHex", () => {
  test("expands short hex and lowercases", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc")
    expect(normalizeHex("abc")).toBe("#aabbcc")
  })

  test("accepts full hex with or without #", () => {
    expect(normalizeHex("#1A2b3C")).toBe("#1a2b3c")
    expect(normalizeHex("1a2b3c")).toBe("#1a2b3c")
  })

  test("trims surrounding whitespace", () => {
    expect(normalizeHex("  #fff  ")).toBe("#ffffff")
  })

  test("rejects anything that is not a hex color", () => {
    for (const bad of ["", "#", "#ab", "#abcd", "#abcdeg", "rgb(0,0,0)", "##fff"]) {
      expect(normalizeHex(bad)).toBeNull()
    }
  })
})
