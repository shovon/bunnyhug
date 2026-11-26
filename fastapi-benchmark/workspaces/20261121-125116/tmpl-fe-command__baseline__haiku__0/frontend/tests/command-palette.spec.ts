import { expect, test } from "@playwright/test"

test.describe("Command palette", () => {
  test("opens with the keyboard shortcut and closes with Escape", async ({
    page,
  }) => {
    await page.goto("/")

    await page.keyboard.press("ControlOrMeta+k")
    const dialog = page.getByRole("dialog", { name: "Command palette" })
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId("command-palette-input")).toBeFocused()

    await page.keyboard.press("Escape")
    await expect(dialog).not.toBeVisible()
  })

  test("opens from the header trigger", async ({ page }) => {
    await page.goto("/")

    await page.getByTestId("command-palette-trigger").click()
    await expect(
      page.getByRole("dialog", { name: "Command palette" }),
    ).toBeVisible()
  })

  test("filters commands and runs the highlighted one with Enter", async ({
    page,
  }) => {
    await page.goto("/")

    await page.keyboard.press("ControlOrMeta+k")
    await page.getByTestId("command-palette-input").fill("items")

    await expect(page.getByTestId("command-palette-item")).toHaveCount(1)
    await expect(page.getByRole("option", { name: "Go to Items" })).toBeVisible()

    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/items$/)
    await expect(
      page.getByRole("dialog", { name: "Command palette" }),
    ).not.toBeVisible()
  })

  test("arrow keys move the highlight and Enter runs it", async ({ page }) => {
    await page.goto("/")

    await page.keyboard.press("ControlOrMeta+k")
    const input = page.getByTestId("command-palette-input")

    // Searching "theme" matches the three appearance commands, in order.
    await input.fill("theme")
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("ArrowDown")
    await expect(page.getByRole("option", { name: "Use system theme" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    await page.keyboard.press("Enter")

    await expect(
      page.getByRole("dialog", { name: "Command palette" }),
    ).not.toBeVisible()
    await expect(page.locator("html")).toHaveClass(/dark|light/)
  })

  test("shows an empty state when nothing matches", async ({ page }) => {
    await page.goto("/")

    await page.keyboard.press("ControlOrMeta+k")
    await page.getByTestId("command-palette-input").fill("zzzqqq")

    await expect(page.getByText("No results found.")).toBeVisible()
    await expect(page.getByTestId("command-palette-item")).toHaveCount(0)
  })
})
