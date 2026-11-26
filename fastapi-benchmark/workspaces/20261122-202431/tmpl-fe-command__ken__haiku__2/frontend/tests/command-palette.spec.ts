import { expect, test } from "@playwright/test"

test("Ctrl+K opens and Escape closes the command palette", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  const search = page.getByRole("textbox", { name: "Search commands" })
  await expect(search).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(search).toBeHidden()
})

test("Typing filters commands and Enter navigates", async ({ page }) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  await page.getByRole("textbox", { name: "Search commands" }).fill("items")
  await expect(page.getByRole("button", { name: /Items/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /Dashboard/ })).toBeHidden()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/items$/)
})

test("Arrow keys move selection and an unmatched query shows no results", async ({
  page,
}) => {
  await page.goto("/")
  await page.keyboard.press("Control+k")
  const search = page.getByRole("textbox", { name: "Search commands" })
  await search.fill("zzzz-no-such-command")
  await expect(page.getByText("No results.")).toBeVisible()
  await search.fill("theme")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("textbox", { name: "Search commands" })).toBeHidden()
})
