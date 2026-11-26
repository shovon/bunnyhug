import { expect, test } from "@playwright/test"
import {
  type Command,
  filterCommands,
  isSubsequence,
  tokenize,
} from "../src/lib/commandSearch"

const cmd = (
  id: string,
  title: string,
  extra: Partial<Command> = {},
): Command => ({ id, title, run: () => {}, ...extra })

const commands: Command[] = [
  cmd("nav:/", "Go to Dashboard", { group: "Navigation", keywords: ["Dashboard"] }),
  cmd("nav:/items", "Go to Items", { group: "Navigation", keywords: ["Items"] }),
  cmd("theme:dark", "Use dark theme", {
    group: "Appearance",
    keywords: ["theme", "dark mode"],
  }),
  cmd("account:logout", "Log out", {
    group: "Account",
    keywords: ["sign out", "logout"],
  }),
]

test.describe("tokenize", () => {
  test("lowercases, trims and splits on whitespace", () => {
    expect(tokenize("  Dark   MODE ")).toEqual(["dark", "mode"])
  })

  test("empty or whitespace-only query yields no tokens", () => {
    expect(tokenize("")).toEqual([])
    expect(tokenize("   ")).toEqual([])
  })
})

test.describe("isSubsequence", () => {
  test("matches characters in order with gaps", () => {
    expect(isSubsequence("gti", "go to items")).toBe(true)
  })

  test("rejects out-of-order characters", () => {
    expect(isSubsequence("sti", "items")).toBe(false)
  })

  test("empty needle always matches", () => {
    expect(isSubsequence("", "anything")).toBe(true)
  })
})

test.describe("filterCommands", () => {
  test("empty query returns all commands in original order", () => {
    expect(filterCommands(commands, "").map((c) => c.id)).toEqual(
      commands.map((c) => c.id),
    )
  })

  test("matches are case-insensitive", () => {
    expect(filterCommands(commands, "LOGOUT").map((c) => c.id)).toEqual([
      "account:logout",
    ])
  })

  test("every token must match", () => {
    expect(filterCommands(commands, "dark theme").map((c) => c.id)).toEqual([
      "theme:dark",
    ])
    expect(filterCommands(commands, "dark items")).toEqual([])
  })

  test("matches keywords, not just titles", () => {
    expect(filterCommands(commands, "sign out").map((c) => c.id)).toEqual([
      "account:logout",
    ])
  })

  test("matches group names", () => {
    expect(
      filterCommands(commands, "appearance").map((c) => c.id),
    ).toEqual(["theme:dark"])
  })

  test("supports fuzzy subsequence matching on titles", () => {
    expect(filterCommands(commands, "gti").map((c) => c.id)).toEqual([
      "nav:/items",
    ])
  })

  test("title prefix outranks mid-title matches", () => {
    const ranked = filterCommands(
      [
        cmd("a", "Show items list"),
        cmd("b", "Items"),
      ],
      "items",
    )
    expect(ranked.map((c) => c.id)).toEqual(["b", "a"])
  })

  test("ties keep original order", () => {
    const ranked = filterCommands(
      [cmd("first", "Alpha tool"), cmd("second", "Alpha tool")],
      "alpha",
    )
    expect(ranked.map((c) => c.id)).toEqual(["first", "second"])
  })

  test("no match returns an empty list", () => {
    expect(filterCommands(commands, "zzzz")).toEqual([])
  })

  test("does not mutate the input array", () => {
    const input = [...commands]
    filterCommands(input, "dark")
    expect(input.map((c) => c.id)).toEqual(commands.map((c) => c.id))
  })
})
