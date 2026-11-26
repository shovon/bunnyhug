import { expect, test } from "@playwright/test"

test("Ctrl+K opens the palette, filter narrows, Enter runs the command", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  const input = page.getByTestId("command-palette-input")
  await expect(input).toBeFocused()

  await input.fill("items")
  await expect(page.getByTestId("command-items")).toBeVisible()
  await expect(page.getByTestId("command-dashboard")).toHaveCount(0)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
  await expect(input).toBeHidden()
})

test("Escape closes the palette and an unmatched query shows an empty state", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  const input = page.getByTestId("command-palette-input")
  await input.fill("zzzz-no-match")
  await expect(page.getByText("No commands found")).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(input).toBeHidden()
})
