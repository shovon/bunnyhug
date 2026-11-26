import { expect, test } from "@playwright/test"

test("Command palette opens with shortcut, filters, and navigates", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")

  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()

  await page.getByRole("combobox").fill("items")
  await expect(palette.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(palette).not.toBeVisible()
  await expect(page).toHaveURL("/items")
})

test("Command palette shows empty state when nothing matches", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByTestId("command-palette-trigger").click()
  await page.getByRole("combobox").fill("zzz-no-such-command")
  await expect(page.getByText("No results found.")).toBeVisible()
})
