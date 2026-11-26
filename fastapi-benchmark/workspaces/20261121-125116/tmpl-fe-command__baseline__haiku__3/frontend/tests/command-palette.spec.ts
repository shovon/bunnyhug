import { type Page, expect, test } from "@playwright/test"

const paletteInput = (page: Page) =>
  page.getByRole("combobox", { name: "Search commands" })

test("Cmd/Ctrl+K opens the command palette with focus in the search box", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")

  await expect(page.getByRole("dialog")).toBeVisible()
  await expect(paletteInput(page)).toBeFocused()
})

test("Clicking the header trigger opens the palette", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("command-palette-trigger").click()

  await expect(page.getByRole("dialog")).toBeVisible()
})

test("Escape closes the command palette", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByRole("dialog")).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).not.toBeVisible()
})

test("Searching and pressing Enter navigates to the matching page", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await paletteInput(page).fill("items")
  await expect(
    page.getByRole("option", { name: "Go to Items" }),
  ).toBeVisible()

  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items$/)
  await expect(page.getByRole("dialog")).not.toBeVisible()
})

test("Arrow keys move the selection before running a command", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await paletteInput(page).fill("go to")

  await page.keyboard.press("ArrowDown")
  const selected = page.locator('[role="option"][aria-selected="true"]')
  await expect(selected).toHaveCount(1)
  await expect(selected).toHaveText(/Items/)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
})

test("Palette shows a message when nothing matches", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await paletteInput(page).fill("zzzz-no-such-command")

  await expect(page.getByText("No results found.")).toBeVisible()
})

test("Palette can switch the theme", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await paletteInput(page).fill("Use Dark theme")
  await page.keyboard.press("Enter")

  await expect(page.locator("html")).toHaveClass(/dark/)
})
