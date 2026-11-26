import { expect, test } from "@playwright/test"

import { validateFiles } from "../src/lib/fileValidation"

const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type })

test.describe("validateFiles", () => {
  test("accepts everything when no rules are given", () => {
    const result = validateFiles([file("a.bin", "application/octet-stream")])
    expect(result.valid).toHaveLength(1)
    expect(result.errors).toEqual([])
  })

  test("matches extensions case-insensitively and MIME wildcards", () => {
    const files = [file("A.PDF", "application/pdf"), file("p.png", "image/png"), file("x.exe", "")]
    const result = validateFiles(files, { accept: ".pdf,image/*" })
    expect(result.valid.map((f) => f.name)).toEqual(["A.PDF", "p.png"])
    expect(result.errors).toEqual(["x.exe: file type not allowed."])
  })

  test("rejects files over maxSize", () => {
    const result = validateFiles([file("big.txt", "text/plain", 2048)], { maxSize: 1024 })
    expect(result.valid).toHaveLength(0)
    expect(result.errors).toHaveLength(1)
  })

  test("keeps only the first file when multiple is false", () => {
    const result = validateFiles([file("a.txt", "text/plain"), file("b.txt", "text/plain")])
    expect(result.valid.map((f) => f.name)).toEqual(["a.txt"])
    expect(result.errors).toHaveLength(1)
  })
})
