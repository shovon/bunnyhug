import { expect, test } from "@playwright/test"

import { isValidHex, normalizeHex } from "../src/lib/color"

test.describe("normalizeHex", () => {
  test("expands short hex and lowercases", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc")
    expect(normalizeHex("f0a")).toBe("#ff00aa")
  })

  test("accepts full hex with or without '#'", () => {
    expect(normalizeHex("#3B82F6")).toBe("#3b82f6")
    expect(normalizeHex("3b82f6")).toBe("#3b82f6")
  })

  test("trims surrounding whitespace", () => {
    expect(normalizeHex("  #fff  ")).toBe("#ffffff")
  })

  test("rejects invalid input", () => {
    expect(normalizeHex("")).toBeNull()
    expect(normalizeHex("#")).toBeNull()
    expect(normalizeHex("#ab")).toBeNull()
    expect(normalizeHex("#abcd")).toBeNull()
    expect(normalizeHex("#abcdeg")).toBeNull()
    expect(normalizeHex("rgb(0,0,0)")).toBeNull()
  })

  test("isValidHex mirrors normalizeHex", () => {
    expect(isValidHex("#123456")).toBe(true)
    expect(isValidHex("#12345")).toBe(false)
  })
})
