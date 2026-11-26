import { expect, type Page, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config.ts"
import { createUser } from "./utils/privateApi"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser } from "./utils/user"

const openPalette = async (page: Page) => {
  await page.goto("/")
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByRole("dialog")).toBeVisible()
  await expect(page.getByTestId("command-palette-input")).toBeFocused()
}

test.describe("Command palette", () => {
  test("opens with Ctrl/Cmd+K and closes with Escape", async ({ page }) => {
    await openPalette(page)

    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("opens from the header trigger button", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("command-palette-trigger").click()

    await expect(page.getByRole("dialog")).toBeVisible()
  })

  test("filters commands as the user types", async ({ page }) => {
    await openPalette(page)

    await page.getByTestId("command-palette-input").fill("items")

    await expect(
      page.getByRole("option", { name: "Go to Items" }),
    ).toBeVisible()
    await expect(
      page.getByRole("option", { name: "Go to Dashboard" }),
    ).not.toBeVisible()
  })

  test("shows an empty state when nothing matches", async ({ page }) => {
    await openPalette(page)

    await page.getByTestId("command-palette-input").fill("zzz-no-such-command")

    await expect(page.getByText("No commands found.")).toBeVisible()
  })

  test("Enter runs the highlighted command and navigates", async ({ page }) => {
    await openPalette(page)

    await page.getByTestId("command-palette-input").fill("items")
    await page.keyboard.press("Enter")

    await expect(page).toHaveURL(/\/items$/)
    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("arrow keys move the selection before Enter runs it", async ({
    page,
  }) => {
    await openPalette(page)

    await page.getByTestId("command-palette-input").fill("go to")
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Enter")

    await expect(page).toHaveURL(/\/items$/)
  })

  test("theme commands change the theme", async ({ page }) => {
    await openPalette(page)

    await page.getByTestId("command-palette-input").fill("theme dark")
    await page.keyboard.press("Enter")

    await expect(page.locator("html")).toHaveClass(/dark/)
  })

  test("query is cleared when the palette is reopened", async ({ page }) => {
    await openPalette(page)

    await page.getByTestId("command-palette-input").fill("items")
    await page.keyboard.press("Escape")
    await page.keyboard.press("ControlOrMeta+k")

    await expect(page.getByTestId("command-palette-input")).toHaveValue("")
  })
})

test.describe("Command palette admin visibility", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("non-superuser does not see the Admin command", async ({ page }) => {
    const email = randomEmail()
    const password = randomPassword()

    await createUser({ email, password })
    await logInUser(page, email, password)

    await openPalette(page)
    await page.getByTestId("command-palette-input").fill("admin")

    await expect(
      page.getByRole("option", { name: "Go to Admin" }),
    ).not.toBeVisible()
  })

  test("superuser sees the Admin command", async ({ page }) => {
    await logInUser(page, firstSuperuser, firstSuperuserPassword)

    await openPalette(page)
    await page.getByTestId("command-palette-input").fill("admin")

    await expect(
      page.getByRole("option", { name: "Go to Admin" }),
    ).toBeVisible()
  })
})
