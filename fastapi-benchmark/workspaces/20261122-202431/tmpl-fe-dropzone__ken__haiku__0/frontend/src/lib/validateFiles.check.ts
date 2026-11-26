// Self-check, no test framework. Run: bun frontend/src/lib/validateFiles.check.ts
import assert from "node:assert/strict"
import { matchesAccept, validateFiles } from "./validateFiles"

const file = (name: string, type: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type })

// extension match is case-insensitive
assert.ok(matchesAccept(file("a.PNG", "image/png"), ".png"))
// wildcard MIME
assert.ok(matchesAccept(file("a.jpg", "image/jpeg"), "image/*"))
assert.ok(!matchesAccept(file("a.txt", "text/plain"), "image/*"))
// exact MIME and mixed tokens
assert.ok(matchesAccept(file("a.pdf", "application/pdf"), "text/csv, application/pdf"))
// empty accept allows everything
assert.ok(matchesAccept(file("a.bin", ""), ""))

// single-file default rejects a multi-drop outright
let r = validateFiles([file("a.txt", ""), file("b.txt", "")])
assert.equal(r.accepted.length, 0)
assert.equal(r.errors.length, 1)

// multiple: rejected and accepted split per file
r = validateFiles(
  [file("a.png", "image/png"), file("b.txt", "text/plain")],
  { accept: "image/*", multiple: true },
)
assert.equal(r.accepted.length, 1)
assert.equal(r.accepted[0].name, "a.png")
assert.equal(r.errors.length, 1)

// size limit
r = validateFiles([file("big.bin", "", 2048)], { maxSize: 1024 })
assert.equal(r.accepted.length, 0)
assert.equal(r.errors.length, 1)

// no options: accept the single file
r = validateFiles([file("ok.bin", "")])
assert.equal(r.accepted.length, 1)
assert.equal(r.errors.length, 0)

console.log("validateFiles: all checks passed")
