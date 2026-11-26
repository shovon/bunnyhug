import { expect, test } from "@playwright/test"

import { matchesAccept, validateFiles } from "../src/lib/fileValidation"

const file = (name: string, size = 10, type = "") => ({ name, size, type })

test.describe("matchesAccept", () => {
  test("empty or missing accept list allows everything", () => {
    expect(matchesAccept(file("a.bin", 1, "application/octet-stream"))).toBe(true)
    expect(matchesAccept(file("a.bin"), [])).toBe(true)
  })

  test("wildcard MIME patterns match by prefix", () => {
    expect(matchesAccept(file("a.png", 1, "image/png"), ["image/*"])).toBe(true)
    expect(matchesAccept(file("a.pdf", 1, "application/pdf"), ["image/*"])).toBe(false)
  })

  test("exact MIME types match exactly", () => {
    expect(matchesAccept(file("a.pdf", 1, "application/pdf"), ["application/pdf"])).toBe(true)
    expect(matchesAccept(file("a.pdfx", 1, "application/pdfx"), ["application/pdf"])).toBe(false)
  })

  test("extensions match case-insensitively on the file name", () => {
    expect(matchesAccept(file("REPORT.CSV"), [".csv"])).toBe(true)
    expect(matchesAccept(file("csv.txt"), [".csv"])).toBe(false)
  })

  test("any rule in the list is sufficient", () => {
    expect(matchesAccept(file("a.pdf", 1, "application/pdf"), ["image/*", ".pdf"])).toBe(true)
  })

  test("blank rules are ignored", () => {
    expect(matchesAccept(file("a.png", 1, "image/png"), ["  ", "image/*"])).toBe(true)
  })
})

test.describe("validateFiles", () => {
  test("accepts everything when no options are given", () => {
    const files = [file("a"), file("b")]
    expect(validateFiles(files)).toEqual({ accepted: files, rejected: [] })
  })

  test("rejects wrong types with reason 'type'", () => {
    const bad = file("a.exe", 1, "application/x-msdownload")
    const result = validateFiles([bad], { accept: ["image/*"] })
    expect(result.accepted).toEqual([])
    expect(result.rejected).toEqual([{ file: bad, reason: "type" }])
  })

  test("rejects files over maxSize with reason 'size'; equal size passes", () => {
    const atLimit = file("ok", 100)
    const over = file("big", 101)
    const result = validateFiles([atLimit, over], { maxSize: 100 })
    expect(result.accepted).toEqual([atLimit])
    expect(result.rejected).toEqual([{ file: over, reason: "size" }])
  })

  test("respects maxFiles counting currentCount, preserving order", () => {
    const files = [file("1"), file("2"), file("3")]
    const result = validateFiles(files, { maxFiles: 3, currentCount: 1 })
    expect(result.accepted).toEqual([files[0], files[1]])
    expect(result.rejected).toEqual([{ file: files[2], reason: "count" }])
  })

  test("is full when currentCount already meets maxFiles", () => {
    const files = [file("1")]
    const result = validateFiles(files, { maxFiles: 2, currentCount: 5 })
    expect(result.accepted).toEqual([])
    expect(result.rejected).toEqual([{ file: files[0], reason: "count" }])
  })

  test("type and size failures do not consume count slots", () => {
    const wrongType = file("a.exe", 1, "application/x-msdownload")
    const tooBig = file("b.png", 999, "image/png")
    const good = file("c.png", 1, "image/png")
    const result = validateFiles([wrongType, tooBig, good], {
      accept: ["image/*"],
      maxSize: 100,
      maxFiles: 1,
    })
    expect(result.accepted).toEqual([good])
    expect(result.rejected.map((r) => r.reason)).toEqual(["type", "size"])
  })
})
