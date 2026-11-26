import { expect, test } from "@playwright/test"

const input = (page: import("@playwright/test").Page) =>
  page.getByTestId("command-palette-input")

test.describe("Command palette", () => {
  test("Ctrl/Cmd+K opens the palette and Escape closes it", async ({ page }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")

    await expect(input(page)).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(input(page)).not.toBeVisible()
  })

  test("header trigger opens the palette", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("command-palette-trigger").click()

    await expect(input(page)).toBeVisible()
  })

  test("searching and pressing Enter navigates to the chosen page", async ({
    page,
  }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")
    await input(page).fill("items")
    await page.keyboard.press("Enter")

    await expect(page).toHaveURL(/\/items$/)
    await expect(page.getByRole("heading", { name: "Items" })).toBeVisible()
    await expect(input(page)).not.toBeVisible()
  })

  test("arrow keys move the highlighted result before Enter", async ({
    page,
  }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")
    await input(page).fill("go to")
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Enter")

    await expect(page).toHaveURL(/\/items$/)
  })

  test("choosing a theme command applies it", async ({ page }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")
    await input(page).fill("dark theme")
    await page.keyboard.press("Enter")

    await expect(page.locator("html")).toHaveClass(/dark/)
  })

  test("shows an empty state when nothing matches", async ({ page }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")
    await input(page).fill("zzzzqqq")

    await expect(page.getByText("No results found.")).toBeVisible()
    await page.keyboard.press("Enter")
    await expect(input(page)).toBeVisible()
  })
})
