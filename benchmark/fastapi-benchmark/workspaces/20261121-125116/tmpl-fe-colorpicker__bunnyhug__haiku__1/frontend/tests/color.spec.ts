import { expect, test } from "@playwright/test"

import { isValidHex, normalizeHex } from "../src/lib/color"

test.describe("normalizeHex", () => {
  test("expands short form and lowercases", () => {
    expect(normalizeHex("#FFF")).toBe("#ffffff")
    expect(normalizeHex("a0C")).toBe("#aa00cc")
  })

  test("accepts long form with or without hash", () => {
    expect(normalizeHex("#1A2b3C")).toBe("#1a2b3c")
    expect(normalizeHex("1a2b3c")).toBe("#1a2b3c")
  })

  test("trims surrounding whitespace", () => {
    expect(normalizeHex("  #123456 ")).toBe("#123456")
  })

  test("rejects non-hex input", () => {
    for (const input of ["", "#", "#12", "#1234", "#12345678", "#ggg", "red", "rgb(0,0,0)"]) {
      expect(normalizeHex(input), input).toBeNull()
    }
  })
})

test.describe("isValidHex", () => {
  test("mirrors normalizeHex", () => {
    expect(isValidHex("#abc")).toBe(true)
    expect(isValidHex("#abcd")).toBe(false)
  })
})
