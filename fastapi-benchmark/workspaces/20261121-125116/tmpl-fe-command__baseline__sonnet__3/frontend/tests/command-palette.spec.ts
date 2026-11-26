import { expect, test } from "@playwright/test"

test("command palette opens with Ctrl+K, filters and navigates", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  const input = page.getByRole("combobox", { name: "Search commands" })
  await expect(input).toBeVisible()

  await input.fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items/)
  await expect(input).not.toBeVisible()
})

test("command palette shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByRole("combobox").fill("zzzzzz")
  await expect(page.getByText("No results found.")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("combobox")).not.toBeVisible()
})
