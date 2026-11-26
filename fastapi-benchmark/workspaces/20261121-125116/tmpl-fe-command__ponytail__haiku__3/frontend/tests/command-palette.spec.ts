import { expect, test } from "@playwright/test"

test("Ctrl/Cmd+K opens the palette, filters commands and runs one", async ({
  page,
}) => {
  await page.goto("/")

  await page.keyboard.press("ControlOrMeta+k")
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()

  await page.getByPlaceholder("Type a command...").fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items$/)
  await expect(dialog).toBeHidden()
})

test("Escape closes the palette without running a command", async ({
  page,
}) => {
  await page.goto("/")

  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")

  await expect(page.getByRole("dialog")).toBeHidden()
  await expect(page).toHaveURL(/\/$/)
})
