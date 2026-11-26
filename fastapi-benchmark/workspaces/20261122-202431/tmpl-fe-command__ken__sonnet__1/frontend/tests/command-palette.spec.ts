import { expect, test } from "@playwright/test"

test("command palette opens with ctrl+k, filters, and navigates", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  const input = page.getByPlaceholder("Type a command...")
  await expect(input).toBeVisible()

  await input.fill("itm")
  await expect(page.getByRole("option")).toHaveCount(1)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items/)
  await expect(input).not.toBeVisible()
})

test("command palette shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByPlaceholder("Type a command...").fill("zzzz")
  await expect(page.getByText("No results.")).toBeVisible()
})
