import { expect, test } from "@playwright/test"

import { filterCommands } from "../src/lib/commandPalette/filter"
import { isPaletteShortcut } from "../src/lib/commandPalette/shortcut"
import type { Command } from "../src/lib/commandPalette/types"

const cmd = (id: string, title: string, extra: Partial<Command> = {}): Command => ({
  id,
  title,
  run: () => {},
  ...extra,
})

test.describe("filterCommands", () => {
  const commands = [
    cmd("a", "Go to Dashboard", { group: "Navigation" }),
    cmd("b", "Go to Items", { group: "Navigation", keywords: ["list"] }),
    cmd("c", "Switch to dark theme", { group: "Appearance" }),
    cmd("d", "Log out", { keywords: ["sign out"] }),
  ]

  test("empty query returns all commands in original order", () => {
    expect(filterCommands(commands, "  ").map((c) => c.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ])
  })

  test("is case-insensitive and ranks prefix matches first", () => {
    expect(filterCommands(commands, "GO").map((c) => c.id)).toEqual([
      "a",
      "b",
    ])
  })

  test("matches group and keywords", () => {
    expect(filterCommands(commands, "appearance").map((c) => c.id)).toEqual([
      "c",
    ])
    expect(filterCommands(commands, "list").map((c) => c.id)).toEqual(["b"])
    expect(filterCommands(commands, "sign").map((c) => c.id)).toEqual(["d"])
  })

  test("supports fuzzy subsequence matches", () => {
    expect(filterCommands(commands, "dsh").map((c) => c.id)).toEqual(["a"])
  })

  test("every term must match", () => {
    expect(filterCommands(commands, "go dark").map((c) => c.id)).toEqual([])
    expect(filterCommands(commands, "go items").map((c) => c.id)).toEqual([
      "b",
    ])
  })

  test("returns nothing when no command matches", () => {
    expect(filterCommands(commands, "zzz")).toEqual([])
  })
})

test.describe("isPaletteShortcut", () => {
  test("accepts Cmd+K and Ctrl+K", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false })).toBe(
      true,
    )
    expect(isPaletteShortcut({ key: "K", metaKey: false, ctrlKey: true })).toBe(
      true,
    )
  })

  test("rejects plain k and other keys", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: false, ctrlKey: false })).toBe(
      false,
    )
    expect(isPaletteShortcut({ key: "j", metaKey: true, ctrlKey: false })).toBe(
      false,
    )
  })
})

test.describe("command palette UI", () => {
  test("opens with the shortcut, filters, and navigates", async ({ page }) => {
    await page.goto("/")

    await page.keyboard.press("ControlOrMeta+k")
    const input = page.getByTestId("command-palette-input")
    await expect(input).toBeVisible()

    await input.fill("items")
    await expect(page.getByTestId("command-palette-option").first()).toContainText(
      "Go to Items",
    )

    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/items$/)
    await expect(input).toBeHidden()
  })

  test("arrow keys move the selection and Escape closes", async ({ page }) => {
    await page.goto("/")

    await page.getByTestId("command-palette-trigger").click()
    const input = page.getByTestId("command-palette-input")
    await expect(input).toBeVisible()

    await page.keyboard.press("ArrowDown")
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveCount(1)
    await expect(input).toHaveAttribute(
      "aria-activedescendant",
      /command-palette-option-nav-items/,
    )

    await page.keyboard.press("Escape")
    await expect(input).toBeHidden()
  })

  test("shows an empty state for unmatched queries", async ({ page }) => {
    await page.goto("/")

    await page.keyboard.press("ControlOrMeta+k")
    await page.getByTestId("command-palette-input").fill("zzzqqq")
    await expect(page.getByText("No results found.")).toBeVisible()
  })
})
