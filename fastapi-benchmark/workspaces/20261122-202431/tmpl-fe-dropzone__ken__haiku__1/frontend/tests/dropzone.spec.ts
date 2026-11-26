import { expect, test } from "@playwright/test"
import { checkFile, matchesAccept, selectFiles } from "../src/lib/dropzone"

const pdf = { name: "report.PDF", size: 1000, type: "application/pdf" }
const png = { name: "photo.png", size: 2 * 2 ** 20, type: "image/png" }

test("matchesAccept handles extensions, MIME wildcards and exact types", () => {
  expect(matchesAccept(pdf, [".pdf"])).toBe(true)
  expect(matchesAccept(png, ["image/*"])).toBe(true)
  expect(matchesAccept(png, ["application/pdf"])).toBe(false)
  expect(matchesAccept(pdf, ["image/*", ".pdf"])).toBe(true)
  expect(matchesAccept({ name: "notes", size: 1, type: "" }, [".txt"])).toBe(false)
})

test("checkFile enforces accept and maxSize", () => {
  expect(checkFile(pdf, {})).toBeNull()
  expect(checkFile(png, { accept: ["image/*"] })).toBeNull()
  expect(checkFile(png, { accept: [".pdf"] })).toBe("file type not allowed")
  expect(checkFile(png, { maxSize: 2 ** 20 })).toBe("larger than 1.0 MB")
  expect(checkFile(png, { maxSize: 2 * 2 ** 20 })).toBeNull()
})

test("selectFiles splits accepted and rejected files", () => {
  const { accepted, rejected } = selectFiles([pdf, png], { accept: [".pdf"] })
  expect(accepted).toEqual([pdf])
  expect(rejected).toEqual([{ name: "photo.png", reason: "file type not allowed" }])
})

test("selectFiles keeps only the first file when multiple is false", () => {
  const { accepted, rejected } = selectFiles([pdf, png], { multiple: false })
  expect(accepted).toEqual([pdf])
  expect(rejected).toEqual([{ name: "photo.png", reason: "only one file allowed" }])
})

test("selectFiles accepts everything when no options are given", () => {
  const { accepted, rejected } = selectFiles([pdf, png], {})
  expect(accepted).toEqual([pdf, png])
  expect(rejected).toEqual([])
})
