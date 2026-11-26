import { expect, test } from "@playwright/test"

test("command palette opens with Ctrl+K and navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByPlaceholder("Type a command...").fill("items")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
})

test("command palette filters out non-matching commands", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByPlaceholder("Type a command...").fill("zzz")
  await expect(page.getByText("No commands found.")).toBeVisible()
})
