import { expect, test } from "@playwright/test"
import {
  filterCommands,
  moveIndex,
} from "../src/components/CommandPalette/commands"

test("filterCommands requires every term and ranks title prefix first", () => {
  const commands = [
    { title: "Dark theme", keywords: ["appearance"] },
    { title: "Go to Items" },
    { title: "Items archive" },
  ]
  expect(filterCommands(commands, "").map((c) => c.title)).toEqual([
    "Dark theme",
    "Go to Items",
    "Items archive",
  ])
  expect(filterCommands(commands, "ITEMS").map((c) => c.title)).toEqual([
    "Items archive",
    "Go to Items",
  ])
  expect(filterCommands(commands, "appear dark").map((c) => c.title)).toEqual(
    ["Dark theme"],
  )
  expect(filterCommands(commands, "items dark")).toEqual([])
})

test("moveIndex wraps in both directions", () => {
  expect(moveIndex(0, -1, 3)).toBe(2)
  expect(moveIndex(2, 1, 3)).toBe(0)
  expect(moveIndex(0, 1, 0)).toBe(0)
})

test("Command palette opens with shortcut and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("items")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items/)
  await expect(page.getByRole("combobox")).toBeHidden()
})
