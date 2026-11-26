import { type Page, expect, test } from "@playwright/test"

const palette = (page: Page) =>
  page.getByRole("combobox", { name: "Search commands" })

test("Ctrl+K opens the palette, filters, and Enter navigates", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  await expect(page.getByRole("dialog")).toBeVisible()
  await palette(page).fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
})

test("Escape closes the palette", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await expect(page.getByRole("dialog")).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).not.toBeVisible()
})

test("Arrow keys move the selection and Enter runs it", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await palette(page).fill("theme")

  await expect(page.getByRole("option")).toHaveCount(3)
  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("option").nth(1)).toHaveAttribute(
    "aria-selected",
    "true",
  )

  await page.keyboard.press("ArrowUp")
  await expect(page.getByRole("option").nth(0)).toHaveAttribute(
    "aria-selected",
    "true",
  )

  await page.keyboard.press("Enter")
  await expect(page.getByRole("dialog")).not.toBeVisible()
})

test("Theme command switches the theme", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await palette(page).fill("dark theme")
  await page.keyboard.press("Enter")

  await expect(page.locator("html")).toHaveClass(/dark/)
})

test("Unmatched query shows no results", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await palette(page).fill("zzzzqqq")

  await expect(page.getByRole("option")).toHaveCount(0)
  await expect(page.getByText("No results")).toBeVisible()
})
