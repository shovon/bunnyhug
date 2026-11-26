import { expect, test } from "@playwright/test"

test("Ctrl+K opens the palette, filters commands and Enter runs the selected one", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")

  const input = page.getByRole("textbox", { name: "Search commands" })
  await expect(input).toBeVisible()

  await input.fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items$/)
  await expect(page.getByRole("textbox", { name: "Search commands" })).toBeHidden()
})

test("Palette shows an empty state for an unmatched query and Escape closes it", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")

  await page.getByRole("textbox", { name: "Search commands" }).fill("zzzz-no-match")
  await expect(page.getByRole("option")).toHaveCount(0)
  await expect(page.getByText("No commands found")).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(page.getByRole("textbox", { name: "Search commands" })).toBeHidden()
})
