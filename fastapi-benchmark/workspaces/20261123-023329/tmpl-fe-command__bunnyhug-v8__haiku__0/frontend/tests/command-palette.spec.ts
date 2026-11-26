import { expect, test } from "@playwright/test"

import { type Command, filterCommands } from "../src/components/CommandPalette/search"

const noop = () => {}
const command = (
  id: string,
  title: string,
  extra: Partial<Command> = {},
): Command => ({ id, title, group: "Test", run: noop, ...extra })

const commands: Command[] = [
  command("a", "Go to Items", { keywords: ["Items"] }),
  command("b", "Light theme", { group: "Appearance", keywords: ["mode"] }),
  command("c", "Log out", { group: "Account", keywords: ["sign out"] }),
  command("d", "Go to User Settings", { keywords: ["profile"] }),
]

test("empty query returns every command in original order", () => {
  expect(filterCommands(commands, "   ").map((c) => c.id)).toEqual([
    "a",
    "b",
    "c",
    "d",
  ])
})

test("matching is case-insensitive, checks keywords and groups, and requires every token", () => {
  expect(filterCommands(commands, "SIGN out").map((c) => c.id)).toEqual(["c"])
  expect(filterCommands(commands, "appearance").map((c) => c.id)).toEqual(["b"])
  expect(filterCommands(commands, "items profile").map((c) => c.id)).toEqual([])
})

test("title prefix matches rank before title substring matches", () => {
  expect(filterCommands(commands, "go").map((c) => c.id)).toEqual(["a", "d"])
  expect(filterCommands(commands, "settings").map((c) => c.id)).toEqual(["d"])
})
