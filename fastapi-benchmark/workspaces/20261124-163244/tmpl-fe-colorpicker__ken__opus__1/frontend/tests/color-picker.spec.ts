import { expect, test } from "@playwright/test"
import { normalizeHex } from "../src/components/ui/color-picker"

test("normalizeHex accepts and normalizes hex colors", () => {
  expect(normalizeHex("#aabbcc")).toBe("#aabbcc")
  expect(normalizeHex("AABBCC")).toBe("#aabbcc")
  expect(normalizeHex("#abc")).toBe("#aabbcc")
  expect(normalizeHex("  #FfF  ")).toBe("#ffffff")
})

test("normalizeHex rejects non-hex input", () => {
  for (const s of ["", "#", "#ab", "#abcd", "#abcdeg", "red", "#aabbccdd"]) {
    expect(normalizeHex(s)).toBeNull()
  }
})
