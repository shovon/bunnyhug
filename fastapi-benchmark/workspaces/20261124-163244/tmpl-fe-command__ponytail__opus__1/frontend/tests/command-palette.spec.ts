import { expect, test } from "@playwright/test"

test("Command palette opens with shortcut and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  const input = page.getByRole("combobox", { name: "Search commands" })
  await expect(input).toBeVisible()

  await input.fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL("/items")
  await expect(input).not.toBeVisible()
})

test("Command palette shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: /Search commands/ }).click()
  await page.getByRole("combobox").fill("zzzz")
  await expect(page.getByText("No results found.")).toBeVisible()
})
