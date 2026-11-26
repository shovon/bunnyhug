import { expect, test } from "@playwright/test"
import {
  describeRejection,
  formatBytes,
  matchesAccept,
  validateFiles,
} from "../src/lib/fileValidation"

// Pure-logic tests: run under the Playwright runner without launching a browser page.

const file = (name: string, type: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type })

test.describe("matchesAccept", () => {
  test("matches wildcard MIME patterns", () => {
    expect(matchesAccept(file("a.png", "image/png"), ["image/*"])).toBe(true)
    expect(matchesAccept(file("a.pdf", "application/pdf"), ["image/*"])).toBe(false)
  })

  test("matches exact MIME types", () => {
    expect(matchesAccept(file("a.pdf", "application/pdf"), ["application/pdf"])).toBe(true)
  })

  test("matches extensions case-insensitively", () => {
    expect(matchesAccept(file("DATA.CSV", ""), [".csv"])).toBe(true)
    expect(matchesAccept(file("data.txt", ""), [".csv"])).toBe(false)
  })
})

test.describe("validateFiles", () => {
  test("accepts everything when no rules are given", () => {
    const files = [file("a.bin", ""), file("b.exe", "")]
    const result = validateFiles(files, {})
    expect(result.accepted).toHaveLength(2)
    expect(result.rejected).toHaveLength(0)
  })

  test("rejects files over maxSize", () => {
    const small = file("small.txt", "text/plain", 5)
    const big = file("big.txt", "text/plain", 100)
    const result = validateFiles([small, big], { maxSize: 50 })
    expect(result.accepted).toEqual([small])
    expect(result.rejected).toEqual([{ file: big, reason: "file-too-large" }])
  })

  test("rejects files with disallowed types", () => {
    const pdf = file("doc.pdf", "application/pdf")
    const exe = file("run.exe", "application/x-msdownload")
    const result = validateFiles([pdf, exe], { accept: ["application/pdf"] })
    expect(result.accepted).toEqual([pdf])
    expect(result.rejected).toEqual([{ file: exe, reason: "file-invalid-type" }])
  })

  test("rejects files beyond maxFiles, keeping the first ones", () => {
    const [a, b, c] = [file("a", ""), file("b", ""), file("c", "")]
    const result = validateFiles([a, b, c], { maxFiles: 2 })
    expect(result.accepted).toEqual([a, b])
    expect(result.rejected).toEqual([{ file: c, reason: "too-many-files" }])
  })
})

test.describe("formatBytes and describeRejection", () => {
  test("formats byte counts", () => {
    expect(formatBytes(512)).toBe("512 B")
    expect(formatBytes(2048)).toBe("2 KB")
    expect(formatBytes(1536)).toBe("1.5 KB")
    expect(formatBytes(5 * 1024 * 1024)).toBe("5 MB")
  })

  test("describes each rejection reason", () => {
    expect(describeRejection("file-too-large", { maxSize: 1024 })).toBe("Files must be 1 KB or smaller.")
    expect(describeRejection("too-many-files", { maxFiles: 1 })).toBe("You can upload at most 1 file at once.")
    expect(describeRejection("file-invalid-type", { accept: [".csv", "image/*"] })).toBe(
      "Allowed file types: .csv, image/*"
    )
  })
})
