import { expect, test } from "@playwright/test"
import { formatBytes, matchesAccept, toAcceptAttribute, validateFiles } from "../src/lib/fileValidation"

function makeFile(name: string, type: string, size = 10): File {
  return new File([new Uint8Array(size)], name, { type })
}

test.describe("matchesAccept", () => {
  test("empty rules accept anything", () => {
    expect(matchesAccept(makeFile("a.bin", "application/octet-stream"))).toBe(true)
  })

  test("exact MIME type", () => {
    expect(matchesAccept(makeFile("a.png", "image/png"), ["image/png"])).toBe(true)
    expect(matchesAccept(makeFile("a.jpg", "image/jpeg"), ["image/png"])).toBe(false)
  })

  test("wildcard MIME type", () => {
    expect(matchesAccept(makeFile("a.jpg", "image/jpeg"), ["image/*"])).toBe(true)
    expect(matchesAccept(makeFile("a.pdf", "application/pdf"), ["image/*"])).toBe(false)
  })

  test("extension match is case-insensitive and ignores type", () => {
    expect(matchesAccept(makeFile("REPORT.PDF", ""), [".pdf"])).toBe(true)
    expect(matchesAccept(makeFile("notes.txt", "application/pdf"), [".pdf"])).toBe(false)
  })

  test("any rule may match", () => {
    expect(matchesAccept(makeFile("a.csv", "text/csv"), ["image/*", ".csv"])).toBe(true)
  })
})

test.describe("validateFiles", () => {
  test("accepts everything when no rules are set", () => {
    const files = [makeFile("a.txt", "text/plain"), makeFile("b.txt", "text/plain")]
    const result = validateFiles(files, {})
    expect(result.accepted).toEqual(files)
    expect(result.rejected).toEqual([])
  })

  test("rejects wrong type with reason 'type'", () => {
    const bad = makeFile("a.exe", "application/x-msdownload")
    const result = validateFiles([bad], { accept: ["image/*"] })
    expect(result.accepted).toEqual([])
    expect(result.rejected).toEqual([{ file: bad, reason: "type" }])
  })

  test("rejects oversized files with reason 'size' and keeps the boundary", () => {
    const atLimit = makeFile("ok.bin", "", 100)
    const over = makeFile("big.bin", "", 101)
    const result = validateFiles([atLimit, over], { maxSize: 100 })
    expect(result.accepted).toEqual([atLimit])
    expect(result.rejected).toEqual([{ file: over, reason: "size" }])
  })

  test("enforces maxFiles as a running total using existingCount", () => {
    const [a, b, c] = [makeFile("a", ""), makeFile("b", ""), makeFile("c", "")]
    const result = validateFiles([a, b, c], { maxFiles: 3 }, 1)
    expect(result.accepted).toEqual([a, b])
    expect(result.rejected).toEqual([{ file: c, reason: "count" }])
  })

  test("type check takes precedence over size and count", () => {
    const f = makeFile("a.exe", "application/x-msdownload", 999)
    const result = validateFiles([f], { accept: ["image/*"], maxSize: 1, maxFiles: 0 })
    expect(result.rejected).toEqual([{ file: f, reason: "type" }])
  })

  test("count limit is zero when existingCount already meets maxFiles", () => {
    const f = makeFile("a", "")
    const result = validateFiles([f], { maxFiles: 2 }, 5)
    expect(result.rejected).toEqual([{ file: f, reason: "count" }])
  })
})

test.describe("helpers", () => {
  test("toAcceptAttribute joins rules or returns undefined", () => {
    expect(toAcceptAttribute(["image/*", ".pdf"])).toBe("image/*,.pdf")
    expect(toAcceptAttribute([])).toBeUndefined()
    expect(toAcceptAttribute()).toBeUndefined()
  })

  test("formatBytes", () => {
    expect(formatBytes(512)).toBe("512 B")
    expect(formatBytes(1024)).toBe("1.0 KB")
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB")
    expect(formatBytes(20 * 1024 * 1024)).toBe("20 MB")
  })
})
