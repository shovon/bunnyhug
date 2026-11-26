import { expect, test } from "@playwright/test"
import { partitionFiles, matchesAccept } from "../src/components/FileDropzone/rules"

// Pure-rule tests: no browser page is used, so these only prove the rules.
const file = (name: string, type: string, size = 1) => {
  const f = new File(["x".repeat(size)], name, { type })
  return f
}

test.describe("FileDropzone rules", () => {
  test("accept patterns match extensions, wildcard MIME, and exact MIME", () => {
    expect(matchesAccept(file("a.PDF", "application/pdf"), [".pdf"])).toBe(true)
    expect(matchesAccept(file("a.png", "image/png"), ["image/*"])).toBe(true)
    expect(matchesAccept(file("a.txt", "text/plain"), ["text/csv"])).toBe(false)
    expect(matchesAccept(file("a.txt", "text/plain"), undefined)).toBe(true)
  })

  test("rejects by type, size, then count, and keeps order", () => {
    const limits = { accept: [".csv"], maxSizeBytes: 10, maxFiles: 2 }
    const a = file("a.csv", "text/csv", 5)
    const b = file("b.exe", "application/x-msdownload", 5)
    const c = file("c.csv", "text/csv", 50)
    const d = file("d.csv", "text/csv", 5)
    const e = file("e.csv", "text/csv", 5)

    const result = partitionFiles([a, b, c, d, e], 0, limits)

    expect(result.accepted).toEqual([a, d])
    expect(result.rejected).toEqual([
      { file: b, reason: "type" },
      { file: c, reason: "size" },
      { file: e, reason: "count" },
    ])
  })

  test("already-held files count against maxFiles", () => {
    const a = file("a.txt", "text/plain")
    const result = partitionFiles([a], 1, { maxFiles: 1 })
    expect(result.accepted).toEqual([])
    expect(result.rejected).toEqual([{ file: a, reason: "count" }])
  })
})
