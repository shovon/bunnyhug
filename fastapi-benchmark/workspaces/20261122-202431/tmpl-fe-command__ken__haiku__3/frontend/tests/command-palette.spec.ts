import { expect, test } from "@playwright/test"

test("Ctrl+K opens the palette, filters, and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  await expect(page.getByRole("dialog")).toBeVisible()

  const search = page.getByLabel("Search commands")
  await search.fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
  await expect(page.getByRole("dialog")).not.toBeVisible()
})

test("Escape closes the palette and it reopens empty", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByLabel("Search commands").fill("theme")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).not.toBeVisible()

  await page.keyboard.press("Control+k")
  await expect(page.getByLabel("Search commands")).toHaveValue("")
})

test("Arrow keys move the selection through matches", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByLabel("Search commands").fill("theme")

  await expect(page.getByRole("option").first()).toHaveAttribute(
    "aria-selected",
    "true",
  )
  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("option").nth(1)).toHaveAttribute(
    "aria-selected",
    "true",
  )
})
