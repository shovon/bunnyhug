import { expect, test } from "@playwright/test"

import { normalizeHex } from "../src/lib/color"

test("normalizeHex accepts 6-digit hex with or without #", () => {
  expect(normalizeHex("#A1B2C3")).toBe("#a1b2c3")
  expect(normalizeHex("a1b2c3")).toBe("#a1b2c3")
  expect(normalizeHex("  #000000 ")).toBe("#000000")
})

test("normalizeHex rejects anything else", () => {
  for (const bad of ["", "#abc", "#gggggg", "#1234567", "rgb(0,0,0)"]) {
    expect(normalizeHex(bad)).toBeNull()
  }
})
