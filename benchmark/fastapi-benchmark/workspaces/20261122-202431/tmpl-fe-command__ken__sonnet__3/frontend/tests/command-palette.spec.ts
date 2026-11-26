import { expect, test } from "@playwright/test"

test("Ctrl+K opens palette, filters, and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()

  await page.getByLabel("Search commands").fill("items")
  await expect(palette.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items/)
  await expect(palette).toBeHidden()
})

test("Escape closes palette; no match shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByLabel("Search commands").fill("zzzz")
  await expect(page.getByText("No results.")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("command-palette")).toBeHidden()
})
