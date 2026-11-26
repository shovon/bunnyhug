import { expect, test } from "@playwright/test"

test("Command palette opens from the header button", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("command-palette-trigger").click()
  await expect(page.getByTestId("command-palette")).toBeVisible()
  await expect(page.getByRole("combobox", { name: "Search commands" })).toBeFocused()
})

test("Command palette opens with keyboard shortcut and closes with Escape", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByTestId("command-palette")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("command-palette")).not.toBeVisible()
})

test("Command palette filters commands and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox", { name: "Search commands" }).fill("items")

  const options = page.getByRole("option")
  await expect(options).toHaveCount(1)
  await expect(options.first()).toHaveText("Go to Items")

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL("/items")
  await expect(page.getByTestId("command-palette")).not.toBeVisible()
})

test("Command palette supports arrow key selection", async ({ page }) => {
  await page.goto("/items")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox", { name: "Search commands" }).fill("go to")

  const options = page.getByRole("option")
  await expect(options.first()).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("ArrowUp")
  await expect(options.last()).toHaveAttribute("aria-selected", "true")
  await expect(options.last()).toHaveText("Go to Settings")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL("/settings")
})

test("Command palette shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page
    .getByRole("combobox", { name: "Search commands" })
    .fill("zzz-no-such-command")
  await expect(page.getByText("No results found.")).toBeVisible()
})

test("Command palette can switch theme", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox", { name: "Search commands" }).fill("dark")
  await page.keyboard.press("Enter")
  await expect(page.locator("html")).toHaveClass(/dark/)
})
