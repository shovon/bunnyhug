import { expect, test } from "@playwright/test"

test("Ctrl+K opens the palette, filters, and Enter navigates", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  const input = page.getByTestId("command-input")
  await expect(input).toBeVisible()

  await input.fill("items")
  await expect(page.getByRole("button", { name: "Go to Items" })).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Go to Dashboard" }),
  ).toHaveCount(0)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
  await expect(input).toHaveCount(0)
})

test("Palette shows empty state and closes on Escape", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByTestId("command-input").fill("zzzzzz")
  await expect(page.getByText("No results.")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("command-input")).toHaveCount(0)
})
