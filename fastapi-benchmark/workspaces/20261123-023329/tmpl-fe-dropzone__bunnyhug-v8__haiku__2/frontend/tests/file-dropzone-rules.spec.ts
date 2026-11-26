import { expect, test } from "@playwright/test"

import {
  formatBytes,
  matchesAccept,
  validateFiles,
} from "../src/components/FileDropzone/rules"

const f = (name: string, type: string, size = 1) => ({ name, type, size })

test("matchesAccept handles extensions, wildcard MIME, and exact MIME", () => {
  expect(matchesAccept(f("A.PDF", "application/pdf"), [".pdf"])).toBe(true)
  expect(matchesAccept(f("a.png", "image/png"), ["image/*"])).toBe(true)
  expect(matchesAccept(f("a.txt", "text/plain"), ["image/*"])).toBe(false)
  expect(matchesAccept(f("a.txt", "text/plain"), ["text/plain"])).toBe(true)
})

test("validateFiles rejects by type, size, and total count", () => {
  const policy = { accept: [".txt"], maxSize: 10, maxFiles: 2 }
  const files = [
    f("ok1.txt", "text/plain", 5),
    f("bad.exe", "application/octet-stream", 5),
    f("big.txt", "text/plain", 11),
    f("ok2.txt", "text/plain", 5),
    f("ok3.txt", "text/plain", 5),
  ]
  const result = validateFiles(files, policy, 0)
  expect(result.accepted.map((x) => x.name)).toEqual(["ok1.txt", "ok2.txt"])
  expect(result.rejected.map((r) => r.reason)).toEqual(["type", "size", "count"])
})

test("validateFiles counts files already held against maxFiles", () => {
  const result = validateFiles([f("a.txt", "text/plain")], { maxFiles: 2 }, 2)
  expect(result.accepted).toEqual([])
  expect(result.rejected[0].reason).toBe("count")
})

test("formatBytes scales units", () => {
  expect(formatBytes(512)).toBe("512 B")
  expect(formatBytes(2048)).toBe("2.0 KB")
  expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB")
})
