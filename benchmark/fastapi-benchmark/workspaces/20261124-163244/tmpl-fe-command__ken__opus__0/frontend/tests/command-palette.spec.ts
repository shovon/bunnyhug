import { expect, test } from "@playwright/test"

test("Ctrl+K opens palette, filter + Enter navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  const input = page.getByRole("combobox")
  await expect(input).toBeFocused()

  await input.fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items/)
  await expect(page.getByRole("combobox")).not.toBeVisible()
})

test("Arrow keys move selection, Escape closes", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("command-palette-button").click()
  const options = page.getByRole("option")
  await expect(options.first()).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("ArrowDown")
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await expect(options.last()).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("combobox")).not.toBeVisible()
})

test("No results message", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("zzzz-nothing")
  await expect(page.getByText("No results found.")).toBeVisible()
})

test("Theme command switches to dark", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("dark")
  await page.keyboard.press("Enter")
  await expect(page.locator("html")).toHaveClass(/dark/)
})
