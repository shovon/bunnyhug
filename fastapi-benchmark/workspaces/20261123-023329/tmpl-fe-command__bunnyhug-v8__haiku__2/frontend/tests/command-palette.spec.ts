import { expect, test } from "@playwright/test"

import {
  type Command,
  buildCommands,
  filterCommands,
  isPaletteShortcut,
  nextIndex,
} from "../src/components/CommandPalette/commands"

const sample: Command[] = [
  { id: "a", title: "Go to Dashboard", group: "Navigation", keywords: ["/"], run: () => {} },
  { id: "b", title: "Go to Items", group: "Navigation", keywords: ["/items"], run: () => {} },
  { id: "c", title: "Log out", group: "Account", keywords: ["sign out"], run: () => {} },
]

test("empty query returns every command in original order", () => {
  expect(filterCommands(sample, "   ").map((c) => c.id)).toEqual(["a", "b", "c"])
})

test("every query term must match the title or a keyword", () => {
  expect(filterCommands(sample, "go items").map((c) => c.id)).toEqual(["b"])
  expect(filterCommands(sample, "go nowhere")).toEqual([])
})

test("keyword-only matches are found and rank below title matches", () => {
  // "sign" only matches Log out via keyword; "items" matches Go to Items via title.
  expect(filterCommands(sample, "sign").map((c) => c.id)).toEqual(["c"])
  expect(filterCommands(sample, "/items").map((c) => c.id)).toEqual(["b"])
})

test("word-prefix title matches rank above mid-word title matches", () => {
  const commands: Command[] = [
    { id: "mid", title: "Unlog out", group: "Account", keywords: [], run: () => {} },
    { id: "start", title: "Log out", group: "Account", keywords: [], run: () => {} },
  ]
  expect(filterCommands(commands, "log").map((c) => c.id)).toEqual(["start", "mid"])
})

test("buildCommands routes actions through the injected source", () => {
  const calls: string[] = []
  const commands = buildCommands({
    navItems: [{ title: "Items", path: "/items" }],
    navigate: (path) => calls.push(`navigate:${path}`),
    logout: () => calls.push("logout"),
    setTheme: (theme) => calls.push(`theme:${theme}`),
  })
  for (const command of commands) command.run()
  expect(calls).toEqual([
    "navigate:/items",
    "navigate:/settings",
    "logout",
    "theme:light",
    "theme:dark",
    "theme:system",
  ])
})

test("Cmd+K and Ctrl+K open the palette; other keys do not", () => {
  expect(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false })).toBe(true)
  expect(isPaletteShortcut({ key: "K", metaKey: false, ctrlKey: true })).toBe(true)
  expect(isPaletteShortcut({ key: "k", metaKey: false, ctrlKey: false })).toBe(false)
  expect(isPaletteShortcut({ key: "j", metaKey: true, ctrlKey: false })).toBe(false)
})

test("arrow navigation wraps in both directions and handles an empty list", () => {
  expect(nextIndex(2, 1, 3)).toBe(0)
  expect(nextIndex(0, -1, 3)).toBe(2)
  expect(nextIndex(0, 1, 0)).toBe(0)
})
