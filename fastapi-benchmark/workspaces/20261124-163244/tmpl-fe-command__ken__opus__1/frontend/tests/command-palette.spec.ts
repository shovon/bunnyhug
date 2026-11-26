import { expect, test } from "@playwright/test"

test("Command palette opens with keyboard shortcut and navigates", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()

  await page.getByPlaceholder("Type a command or search...").fill("items")
  await expect(palette.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")

  await expect(palette).not.toBeVisible()
  await expect(page).toHaveURL(/\/items/)
  await expect(page.getByRole("heading", { name: "Items" })).toBeVisible()
})

test("Command palette opens from header button and shows empty state", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByTestId("command-palette-button").click()
  await page
    .getByPlaceholder("Type a command or search...")
    .fill("zzz-no-such-command")
  await expect(page.getByText("No results found.")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("command-palette")).not.toBeVisible()
})

test("Command palette switches theme", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await page.getByPlaceholder("Type a command or search...").fill("dark")
  await page.keyboard.press("Enter")
  await expect(page.locator("html")).toHaveClass(/dark/)
})
