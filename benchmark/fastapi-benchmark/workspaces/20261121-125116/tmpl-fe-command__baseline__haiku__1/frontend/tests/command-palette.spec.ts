import { expect, test } from "@playwright/test"

test.beforeEach(async ({ page }) => {
  await page.goto("/")
})

test("Cmd/Ctrl+K opens the command palette", async ({ page }) => {
  await expect(page.getByTestId("command-palette")).not.toBeVisible()
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByTestId("command-palette")).toBeVisible()
  await expect(page.getByTestId("command-palette-input")).toBeFocused()
})

test("Header button opens the command palette", async ({ page }) => {
  await page.getByTestId("command-palette-trigger").click()
  await expect(page.getByTestId("command-palette")).toBeVisible()
})

test("Escape closes the command palette", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByTestId("command-palette")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("command-palette")).not.toBeVisible()
})

test("Typing filters the command list", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+k")
  const input = page.getByTestId("command-palette-input")
  const items = page.getByTestId("command-palette-item")

  const total = await items.count()
  expect(total).toBeGreaterThan(1)

  await input.fill("items")
  await expect(items).toHaveCount(1)
  await expect(items.first()).toHaveText(/Go to Items/)

  await input.fill("zzz-no-match")
  await expect(items).toHaveCount(0)
  await expect(page.getByText("No results found.")).toBeVisible()
})

test("Enter runs the highlighted command", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByTestId("command-palette-input").fill("items")
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items$/)
  await expect(page.getByTestId("command-palette")).not.toBeVisible()
})

test("Arrow keys move the highlight before Enter", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByTestId("command-palette-input").fill("go to")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items$/)
})

test("Clicking a command runs it", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByTestId("command-palette-input").fill("user settings")
  await page.getByTestId("command-palette-item").first().click()

  await expect(page).toHaveURL(/\/settings$/)
})

test("Theme commands switch the color theme", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByTestId("command-palette-input").fill("light theme")
  await page.keyboard.press("Enter")

  await expect(page.locator("html")).toHaveClass(/light/)
})
