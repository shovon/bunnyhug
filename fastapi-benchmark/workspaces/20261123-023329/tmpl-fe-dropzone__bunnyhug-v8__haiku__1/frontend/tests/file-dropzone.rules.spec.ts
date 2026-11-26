import { expect, test } from "@playwright/test"
import { validateFiles } from "../src/components/FileDropzone/rules"

const file = (name: string, type: string, size = 1) =>
  new File([new Uint8Array(size)], name, { type })

test.describe("FileDropzone rules", () => {
  test("no options accepts everything", () => {
    const files = [file("a.bin", ""), file("b.png", "image/png")]
    const result = validateFiles(files, {})
    expect(result.accepted).toEqual(files)
    expect(result.rejected).toEqual([])
  })

  test("accept matches extensions case-insensitively and MIME wildcards", () => {
    const pdf = file("Report.PDF", "application/pdf")
    const png = file("logo.png", "image/png")
    const txt = file("notes.txt", "text/plain")
    const result = validateFiles([pdf, png, txt], { accept: [".pdf", "image/*"] })
    expect(result.accepted).toEqual([pdf, png])
    expect(result.rejected).toEqual([{ file: txt, reason: "type" }])
  })

  test("size limit rejects files over the limit", () => {
    const small = file("small.txt", "text/plain", 10)
    const big = file("big.txt", "text/plain", 11)
    const result = validateFiles([small, big], { maxSizeBytes: 10 })
    expect(result.accepted).toEqual([small])
    expect(result.rejected).toEqual([{ file: big, reason: "size" }])
  })

  test("count limit does not consume slots for type or size rejections", () => {
    const bad = file("bad.exe", "application/x-msdownload", 1)
    const a = file("a.txt", "text/plain", 1)
    const huge = file("huge.txt", "text/plain", 100)
    const b = file("b.txt", "text/plain", 1)
    const c = file("c.txt", "text/plain", 1)
    const result = validateFiles([bad, a, huge, b, c], {
      accept: ["text/plain"],
      maxSizeBytes: 10,
      maxFiles: 2,
    })
    expect(result.accepted).toEqual([a, b])
    expect(result.rejected).toEqual([
      { file: bad, reason: "type" },
      { file: huge, reason: "size" },
      { file: c, reason: "count" },
    ])
  })
})
