import { expect, test } from "@playwright/test"

import {
  buildCommands,
  type CommandDeps,
  matchCommands,
} from "../src/components/CommandPalette/commands"

const deps = (isSuperuser: boolean): CommandDeps => ({
  isSuperuser,
  navigate: () => {},
  setTheme: () => {},
  logout: () => {},
})

test.describe("command palette rules", () => {
  test("admin page is only offered to superusers", () => {
    const titles = (d: CommandDeps) =>
      buildCommands(d).map((c) => c.title)

    expect(titles(deps(true))).toContain("Go to Admin")
    expect(titles(deps(false))).not.toContain("Go to Admin")
  })

  test("an empty query returns every command in order", () => {
    const commands = buildCommands(deps(true))
    expect(matchCommands(commands, "   ")).toEqual(commands)
  })

  test("every query token must match", () => {
    const commands = buildCommands(deps(true))
    const ids = matchCommands(commands, "dark mode").map((c) => c.id)
    expect(ids).toEqual(["theme:dark"])
  })

  test("title-prefix matches rank ahead of other matches", () => {
    const commands = buildCommands(deps(true))
    const first = matchCommands(commands, "items")[0]
    expect(first.title).toBe("Go to Items")
  })

  test("no match returns an empty list", () => {
    expect(matchCommands(buildCommands(deps(true)), "zzzz")).toEqual([])
  })
})
