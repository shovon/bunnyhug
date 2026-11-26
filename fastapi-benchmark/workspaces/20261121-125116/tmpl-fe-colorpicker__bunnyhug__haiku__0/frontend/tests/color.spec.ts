import { expect, test } from "@playwright/test"

import { normalizeHex } from "../src/lib/color"

test.describe("normalizeHex", () => {
  test("expands short form and lowercases", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc")
    expect(normalizeHex("abc")).toBe("#aabbcc")
  })

  test("accepts long form with or without hash", () => {
    expect(normalizeHex("#1A2B3C")).toBe("#1a2b3c")
    expect(normalizeHex("1a2b3c")).toBe("#1a2b3c")
  })

  test("trims surrounding whitespace", () => {
    expect(normalizeHex("  #fff  ")).toBe("#ffffff")
  })

  test("rejects invalid input", () => {
    expect(normalizeHex("")).toBeNull()
    expect(normalizeHex("#")).toBeNull()
    expect(normalizeHex("#ab")).toBeNull()
    expect(normalizeHex("#abcd")).toBeNull()
    expect(normalizeHex("#abcde")).toBeNull()
    expect(normalizeHex("#abcdefa")).toBeNull()
    expect(normalizeHex("#ggg")).toBeNull()
    expect(normalizeHex("rgb(0,0,0)")).toBeNull()
  })
})
