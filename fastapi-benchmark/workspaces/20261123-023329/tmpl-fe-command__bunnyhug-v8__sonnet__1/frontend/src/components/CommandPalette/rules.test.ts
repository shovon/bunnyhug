import { expect, test } from "@playwright/test"

import { availableCommands, filterCommands, moveSelection } from "./rules"

test("admin command only for superusers", () => {
  expect(availableCommands(false).some((c) => c.id === "go-admin")).toBe(false)
  expect(availableCommands(true).some((c) => c.id === "go-admin")).toBe(true)
})

test("filter matches all words case-insensitively", () => {
  const cmds = availableCommands(true)
  expect(filterCommands(cmds, "DARK theme").map((c) => c.id)).toEqual(["theme-dark"])
  expect(filterCommands(cmds, "").length).toBe(cmds.length)
  expect(filterCommands(cmds, "zzz")).toEqual([])
})

test("selection wraps", () => {
  expect(moveSelection(0, -1, 3)).toBe(2)
  expect(moveSelection(2, 1, 3)).toBe(0)
  expect(moveSelection(0, 1, 0)).toBe(0)
})
