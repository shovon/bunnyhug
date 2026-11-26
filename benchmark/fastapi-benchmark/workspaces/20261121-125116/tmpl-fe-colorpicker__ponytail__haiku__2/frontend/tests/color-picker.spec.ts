import { expect, test } from "@playwright/test"

import { normalizeHex } from "../src/lib/color"

test.describe("normalizeHex", () => {
  test("accepts 6-digit hex with or without #, returns lowercase #rrggbb", () => {
    expect(normalizeHex("#A1B2C3")).toBe("#a1b2c3")
    expect(normalizeHex("a1b2c3")).toBe("#a1b2c3")
    expect(normalizeHex("  #000000  ")).toBe("#000000")
  })

  test("rejects anything else", () => {
    expect(normalizeHex("")).toBeNull()
    expect(normalizeHex("#abc")).toBeNull()
    expect(normalizeHex("#abcd123")).toBeNull()
    expect(normalizeHex("#ggg000")).toBeNull()
    expect(normalizeHex("rgb(0,0,0)")).toBeNull()
  })
})
