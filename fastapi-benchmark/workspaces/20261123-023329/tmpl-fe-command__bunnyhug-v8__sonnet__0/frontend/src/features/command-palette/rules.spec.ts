import { expect, test } from "@playwright/test"

import { type Command, filterCommands, moveIndex } from "./rules"

const cmd = (title: string): Command => ({ id: title, title, run: () => {} })

test("filterCommands matches all terms case-insensitively; empty query keeps all", () => {
  const all = [cmd("Go to Items"), cmd("Theme: Dark"), cmd("Log out")]
  expect(filterCommands(all, "").length).toBe(3)
  expect(filterCommands(all, "  THEME dark").map((c) => c.title)).toEqual([
    "Theme: Dark",
  ])
  expect(filterCommands(all, "zzz")).toEqual([])
})

test("moveIndex wraps both ways and tolerates empty lists", () => {
  expect(moveIndex(2, 1, 3)).toBe(0)
  expect(moveIndex(0, -1, 3)).toBe(2)
  expect(moveIndex(0, 1, 0)).toBe(0)
})
