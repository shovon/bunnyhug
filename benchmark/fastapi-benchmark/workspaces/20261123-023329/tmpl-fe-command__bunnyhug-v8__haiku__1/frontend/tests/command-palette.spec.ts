import { expect, test } from "@playwright/test"

import { buildCommands } from "../src/components/CommandPalette/commands"
import {
  type Command,
  filterCommands,
  moveIndex,
} from "../src/components/CommandPalette/rules"

const noop = () => {}
const cmd = (id: string, title: string, keywords: string[] = []): Command => ({
  id,
  title,
  group: "Test",
  keywords,
  run: noop,
})

const registry = [
  cmd("a", "Go to Items", ["/items"]),
  cmd("b", "Go to Admin", ["/admin"]),
  cmd("c", "Log Out", ["sign out"]),
]

// Pure rule tests: no page is opened, so no browser is needed for these.
test("empty query returns every command in registry order", () => {
  expect(filterCommands(registry, "   ").map((c) => c.id)).toEqual([
    "a",
    "b",
    "c",
  ])
})

test("every term must match, case-insensitively", () => {
  expect(filterCommands(registry, "GO items").map((c) => c.id)).toEqual(["a"])
  expect(filterCommands(registry, "go log").map((c) => c.id)).toEqual([])
})

test("keywords are searched", () => {
  expect(filterCommands(registry, "sign").map((c) => c.id)).toEqual(["c"])
})

test("title prefix matches rank above title substring matches", () => {
  const commands = [cmd("x", "Show Items"), cmd("y", "Items list")]
  expect(filterCommands(commands, "items").map((c) => c.id)).toEqual([
    "y",
    "x",
  ])
})

test("moveIndex wraps at both ends and handles an empty list", () => {
  expect(moveIndex(0, -1, 3)).toBe(2)
  expect(moveIndex(2, 1, 3)).toBe(0)
  expect(moveIndex(1, 1, 3)).toBe(2)
  expect(moveIndex(0, 1, 0)).toBe(0)
})

test("admin command is only registered for superusers", () => {
  const deps = {
    navigate: noop,
    setTheme: noop,
    logout: noop,
  }
  const titles = (isSuperuser: boolean) =>
    buildCommands({ ...deps, isSuperuser }).map((c) => c.title)

  expect(titles(false)).not.toContain("Go to Admin")
  expect(titles(true)).toContain("Go to Admin")
})
