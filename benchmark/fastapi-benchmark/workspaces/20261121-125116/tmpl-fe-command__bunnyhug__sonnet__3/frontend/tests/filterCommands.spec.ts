import { expect, test } from "@playwright/test"

import { filterCommands } from "../src/lib/filterCommands"

const items = [
  { title: "Go to Dashboard" },
  { title: "Go to Items", keywords: ["products"] },
  { title: "Log Out", keywords: ["sign out"] },
]

test("empty query returns everything in order", () => {
  expect(filterCommands(items, "")).toEqual(items)
})

test("substring match is case-insensitive", () => {
  expect(filterCommands(items, "ITEMS")).toEqual([items[1]])
})

test("matches keywords", () => {
  expect(filterCommands(items, "sign")).toEqual([items[2]])
})

test("subsequence matches rank after substring matches", () => {
  const r = filterCommands(items, "gdb")
  expect(r).toEqual([items[0]])
})

test("no match returns empty", () => {
  expect(filterCommands(items, "zzz")).toEqual([])
})
