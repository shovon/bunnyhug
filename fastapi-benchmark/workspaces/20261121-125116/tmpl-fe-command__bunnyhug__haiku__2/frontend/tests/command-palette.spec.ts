import { expect, test } from "@playwright/test"

test.beforeEach(async ({ page }) => {
  await page.goto("/")
})

test("Ctrl+K opens the command palette and Escape closes it", async ({
  page,
}) => {
  await expect(page.getByTestId("command-palette")).toBeHidden()
  await page.keyboard.press("Control+k")
  await expect(page.getByTestId("command-palette")).toBeVisible()
  await expect(page.getByTestId("command-palette-input")).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("command-palette")).toBeHidden()
})

test("header trigger opens the palette", async ({ page }) => {
  await page.getByTestId("command-palette-trigger").click()
  await expect(page.getByTestId("command-palette")).toBeVisible()
})

test("searching and pressing Enter runs the selected command", async ({
  page,
}) => {
  await page.keyboard.press("Control+k")
  await page.getByTestId("command-palette-input").fill("go to items")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
  await expect(page.getByTestId("command-palette")).toBeHidden()
})

test("arrow keys move the selection through results", async ({ page }) => {
  await page.keyboard.press("Control+k")
  const input = page.getByTestId("command-palette-input")
  await input.fill("theme")
  const options = page.getByTestId("command-palette-option")
  await expect(options.first()).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("ArrowDown")
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true")
})

test("shows an empty state when nothing matches", async ({ page }) => {
  await page.keyboard.press("Control+k")
  await page.getByTestId("command-palette-input").fill("zzzzqqq")
  await expect(page.getByText("No commands found.")).toBeVisible()
})
