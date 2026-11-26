import { expect, test } from "@playwright/test"

import { parseHex } from "../src/components/ColorPicker/color"

// The one rule the type checker cannot see: what counts as a valid colour
// and how it is normalised.
test("parseHex normalises valid hex input and rejects everything else", () => {
  expect(parseHex("#abc")).toBe("#aabbcc")
  expect(parseHex("ABC")).toBe("#aabbcc")
  expect(parseHex("  #AABBCC  ")).toBe("#aabbcc")
  expect(parseHex("abcdef")).toBe("#abcdef")

  expect(parseHex("")).toBeNull()
  expect(parseHex("#abcd")).toBeNull()
  expect(parseHex("#gggggg")).toBeNull()
  expect(parseHex("red")).toBeNull()
})
