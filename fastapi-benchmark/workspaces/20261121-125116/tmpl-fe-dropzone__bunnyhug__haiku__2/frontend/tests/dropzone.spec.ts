import { expect, test } from "@playwright/test"

import { matchesAccept, validateFiles } from "../src/lib/dropzone"

const file = (name: string, type = "", size = 1) => new File(["x".repeat(size)], name, { type })

test.describe("matchesAccept", () => {
  test("accepts everything when accept is undefined or empty", () => {
    expect(matchesAccept(file("a.exe", "application/x-msdownload"), undefined)).toBe(true)
    expect(matchesAccept(file("a.exe"), "  ")).toBe(true)
  })

  test("matches extensions case-insensitively", () => {
    expect(matchesAccept(file("Report.PDF"), ".pdf")).toBe(true)
    expect(matchesAccept(file("report.pdf.zip"), ".pdf")).toBe(false)
  })

  test("matches exact MIME types", () => {
    expect(matchesAccept(file("a.bin", "application/pdf"), "application/pdf")).toBe(true)
    expect(matchesAccept(file("a.bin", "application/json"), "application/pdf")).toBe(false)
  })

  test("matches wildcard MIME types without matching the bare prefix", () => {
    expect(matchesAccept(file("a.png", "image/png"), "image/*")).toBe(true)
    expect(matchesAccept(file("a.txt", "text/plain"), "image/*")).toBe(false)
    expect(matchesAccept(file("a.txt", ""), "image/*")).toBe(false)
  })

  test("treats a comma-separated list as OR", () => {
    const accept = ".pdf, image/*"
    expect(matchesAccept(file("a.pdf"), accept)).toBe(true)
    expect(matchesAccept(file("a.jpg", "image/jpeg"), accept)).toBe(true)
    expect(matchesAccept(file("a.txt", "text/plain"), accept)).toBe(false)
  })
})

test.describe("validateFiles", () => {
  test("returns all files as accepted with no constraints", () => {
    const files = [file("a.txt"), file("b.txt")]
    const result = validateFiles(files)
    expect(result.accepted).toEqual(files)
    expect(result.rejected).toEqual([])
  })

  test("rejects files with the wrong type and reports reason 'type'", () => {
    const good = file("a.pdf", "application/pdf")
    const bad = file("b.exe", "application/octet-stream")
    const result = validateFiles([good, bad], { accept: ".pdf" })
    expect(result.accepted).toEqual([good])
    expect(result.rejected).toEqual([{ file: bad, reason: "type" }])
  })

  test("rejects files over maxSize and reports reason 'size'", () => {
    const small = file("small.txt", "", 10)
    const big = file("big.txt", "", 100)
    const result = validateFiles([small, big], { maxSize: 50 })
    expect(result.accepted).toEqual([small])
    expect(result.rejected).toEqual([{ file: big, reason: "size" }])
  })

  test("allows a file exactly at maxSize", () => {
    const exact = file("exact.txt", "", 50)
    expect(validateFiles([exact], { maxSize: 50 }).accepted).toEqual([exact])
  })

  test("enforces maxFiles in input order and reports reason 'count'", () => {
    const [a, b, c] = [file("a"), file("b"), file("c")]
    const result = validateFiles([a, b, c], { maxFiles: 2 })
    expect(result.accepted).toEqual([a, b])
    expect(result.rejected).toEqual([{ file: c, reason: "count" }])
  })

  test("does not count type/size rejections against maxFiles", () => {
    const bad = file("bad.exe", "application/x-msdownload")
    const a = file("a.pdf", "application/pdf")
    const b = file("b.pdf", "application/pdf")
    const result = validateFiles([bad, a, b], { accept: ".pdf", maxFiles: 1 })
    expect(result.accepted).toEqual([a])
    expect(result.rejected).toEqual([
      { file: bad, reason: "type" },
      { file: b, reason: "count" },
    ])
  })

  test("multiple: false caps accepted files at one", () => {
    const [a, b] = [file("a"), file("b")]
    const result = validateFiles([a, b], { multiple: false, maxFiles: 10 })
    expect(result.accepted).toEqual([a])
    expect(result.rejected).toEqual([{ file: b, reason: "count" }])
  })

  test("checks type before size", () => {
    const f = file("a.exe", "application/x-msdownload", 100)
    expect(validateFiles([f], { accept: ".pdf", maxSize: 10 }).rejected).toEqual([{ file: f, reason: "type" }])
  })
})
