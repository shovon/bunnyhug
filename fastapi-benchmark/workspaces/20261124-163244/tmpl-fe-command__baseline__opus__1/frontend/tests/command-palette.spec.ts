import { expect, test } from "@playwright/test"

test("Opens with keyboard shortcut and closes with Escape", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()
  await expect(page.getByRole("combobox")).toBeFocused()

  await page.keyboard.press("Escape")
  await expect(palette).toBeHidden()
})

test("Opens from the header button", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("command-palette-trigger").click()
  await expect(page.getByTestId("command-palette")).toBeVisible()
})

test("Filters commands and navigates with Enter", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("items")

  await expect(page.getByRole("option", { name: "Go to Items" })).toHaveAttribute(
    "aria-selected",
    "true",
  )
  await expect(page.getByRole("option", { name: "Log out" })).toHaveCount(0)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL("/items")
  await expect(page.getByTestId("command-palette")).toBeHidden()
})

test("Matches on keywords", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("password")
  await expect(
    page.getByRole("option", { name: "Go to Settings" }),
  ).toBeVisible()
})

test("Arrow keys move the selection", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("theme")

  const light = page.getByRole("option", { name: "Switch to light theme" })
  const dark = page.getByRole("option", { name: "Switch to dark theme" })
  await expect(light).toHaveAttribute("aria-selected", "true")

  await page.keyboard.press("ArrowDown")
  await expect(dark).toHaveAttribute("aria-selected", "true")
  await expect(light).toHaveAttribute("aria-selected", "false")

  await page.keyboard.press("Enter")
  await expect(page.locator("html")).toHaveClass(/dark/)
})

test("Shows empty state when nothing matches", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("zzzzqqq")
  await expect(page.getByText("No results found.")).toBeVisible()
})

test("Clicking a command runs it", async ({ page }) => {
  await page.goto("/items")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("option", { name: "Go to Settings" }).click()
  await expect(page).toHaveURL("/settings")
})
