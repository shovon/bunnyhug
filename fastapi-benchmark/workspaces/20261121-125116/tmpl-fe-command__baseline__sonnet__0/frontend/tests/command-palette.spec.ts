import { expect, test } from "@playwright/test"

test("Command palette opens with Ctrl+K and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  const input = page.getByRole("combobox", { name: "Search commands" })
  await expect(input).toBeVisible()

  await input.fill("items")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items/)
  await expect(input).not.toBeVisible()
})

test("Command palette shows empty state and closes on Escape", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  const input = page.getByRole("combobox", { name: "Search commands" })
  await input.fill("zzzzzz")
  await expect(page.getByText("No results found.")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(input).not.toBeVisible()
})
