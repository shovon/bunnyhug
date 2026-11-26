import { expect, test } from "@playwright/test"

test("Command palette opens with Ctrl+K and closes with Escape", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await expect(page.getByPlaceholder("Type a command or search...")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(
    page.getByPlaceholder("Type a command or search..."),
  ).not.toBeVisible()
})

test("Command palette filters and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByPlaceholder("Type a command or search...").fill("settings")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/settings/)
})

test("Command palette shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByPlaceholder("Type a command or search...").fill("zzzzzz")
  await expect(page.getByText("No results found.")).toBeVisible()
})
