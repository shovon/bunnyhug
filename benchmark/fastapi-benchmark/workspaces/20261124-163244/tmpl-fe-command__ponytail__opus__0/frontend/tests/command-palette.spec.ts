import { expect, test } from "@playwright/test"

test("Command palette filters and runs a command", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")

  const input = page.getByRole("combobox")
  await expect(input).toBeVisible()

  await input.fill("sett")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL("/settings")
  await expect(input).not.toBeVisible()
})

test("Command palette shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("zzzz")
  await expect(page.getByText("No results found.")).toBeVisible()
})
