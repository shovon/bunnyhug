import { expect, test } from "@playwright/test"

test("Ctrl+K opens the palette and Enter runs the selected command", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()

  await page.getByPlaceholder("Type a command...").fill("items")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items$/)
  await expect(palette).not.toBeVisible()
})

test("Escape closes the palette without navigating", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()
  await page.keyboard.press("Escape")

  await expect(palette).not.toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})

test("Unmatched query shows empty state", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  await page.getByPlaceholder("Type a command...").fill("zzzz-no-match")
  await expect(page.getByText("No commands found.")).toBeVisible()
  await expect(page.getByRole("option")).toHaveCount(0)
})

test("Arrow keys move the selection and Enter runs it", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  const input = page.getByPlaceholder("Type a command...")
  await input.fill("go to")
  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("option").nth(1)).toHaveAttribute(
    "aria-selected",
    "true",
  )
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/items$/)
})

test("Log Out command returns to the login page", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")

  await page.getByPlaceholder("Type a command...").fill("log out")
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/login$/)
})
