import { expect, type Page, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config.ts"
import { createUser } from "./utils/privateApi"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser } from "./utils/user"

/**
 * Walks through the Add User wizard: Account -> Password -> Permissions.
 * Leaves the dialog on the final step without saving.
 */
async function fillAddUserWizard(
  page: Page,
  {
    email,
    password,
    fullName,
    isSuperuser = false,
    isActive = false,
  }: {
    email: string
    password: string
    fullName?: string
    isSuperuser?: boolean
    isActive?: boolean
  },
) {
  await page.getByRole("button", { name: "Add User" }).click()

  await page.getByPlaceholder("Email").fill(email)
  if (fullName) await page.getByPlaceholder("Full name").fill(fullName)
  await page.getByRole("button", { name: "Next" }).click()

  await page.getByPlaceholder("Password").first().fill(password)
  await page.getByPlaceholder("Password").last().fill(password)
  await page.getByRole("button", { name: "Next" }).click()

  if (isSuperuser) await page.getByLabel("Is superuser?").check()
  if (isActive) await page.getByLabel("Is active?").check()
}

test("Admin page is accessible and shows correct title", async ({ page }) => {
  await page.goto("/admin")
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()
  await expect(
    page.getByText("Manage user accounts and permissions"),
  ).toBeVisible()
})

test("Add User button is visible", async ({ page }) => {
  await page.goto("/admin")
  await expect(page.getByRole("button", { name: "Add User" })).toBeVisible()
})

test.describe("Admin user management", () => {
  test("Create a new user successfully", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()
    const fullName = "Test User Admin"

    await fillAddUserWizard(page, { email, password, fullName })

    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()

    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await expect(userRow).toBeVisible()
  })

  test("Create a superuser", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()

    await fillAddUserWizard(page, {
      email,
      password,
      isSuperuser: true,
      isActive: true,
    })

    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()

    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await expect(userRow.getByText("Superuser")).toBeVisible()
  })

  test("Edit a user successfully", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()
    const originalName = "Original Name"
    const updatedName = "Updated Name"

    await fillAddUserWizard(page, { email, password, fullName: originalName })
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()
    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await userRow.getByRole("button").click()

    await page.getByRole("menuitem", { name: "Edit User" }).click()

    await page.getByPlaceholder("Full name").fill(updatedName)
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User updated successfully")).toBeVisible()
    await expect(page.getByText(updatedName)).toBeVisible()
  })

  test("Delete a user successfully", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()

    await fillAddUserWizard(page, { email, password })
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()

    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await userRow.getByRole("button").click()

    await page.getByRole("menuitem", { name: "Delete User" }).click()

    await page.getByRole("button", { name: "Delete" }).click()

    await expect(
      page.getByText("The user was deleted successfully"),
    ).toBeVisible()

    await expect(
      page.getByRole("row").filter({ hasText: email }),
    ).not.toBeVisible()
  })

  test("Cancel user creation", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()
    await page.getByPlaceholder("Email").fill("test@example.com")

    await page.getByRole("button", { name: "Cancel" }).click()

    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("Email is required and must be valid", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill("invalid-email")
    await page.getByPlaceholder("Email").blur()

    await expect(page.getByText("Invalid email address")).toBeVisible()
  })

  test("Password must be at least 8 characters", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(randomEmail())
    await page.getByRole("button", { name: "Next" }).click()

    await page.getByPlaceholder("Password").first().fill("short")
    await page.getByPlaceholder("Password").last().fill("short")
    await page.getByRole("button", { name: "Next" }).click()

    await expect(
      page.getByText("Password must be at least 8 characters"),
    ).toBeVisible()
    await expect(page.getByLabel("Is superuser?")).not.toBeVisible()
  })

  test("Passwords must match", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(randomEmail())
    await page.getByRole("button", { name: "Next" }).click()

    await page.getByPlaceholder("Password").first().fill(randomPassword())
    await page.getByPlaceholder("Password").last().fill("different12345")
    await page.getByPlaceholder("Password").last().blur()

    await expect(page.getByText("The passwords don't match")).toBeVisible()
  })
})

test.describe("Add User wizard navigation", () => {
  test("Shows the first step and no Back button initially", async ({
    page,
  }) => {
    await page.goto("/admin")
    await page.getByRole("button", { name: "Add User" }).click()

    const dialog = page.getByRole("dialog")
    await expect(dialog.getByText("Step 1 of 3")).toBeVisible()
    await expect(dialog.getByRole("heading", { name: "Account" })).toBeVisible()
    await expect(dialog.getByRole("button", { name: "Back" })).toHaveCount(0)
    await expect(dialog.getByRole("button", { name: "Save" })).toHaveCount(0)
  })

  test("Cannot advance past a step with invalid fields", async ({ page }) => {
    await page.goto("/admin")
    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill("invalid-email")
    await page.getByRole("button", { name: "Next" }).click()

    await expect(page.getByText("Invalid email address")).toBeVisible()
    await expect(page.getByText("Step 1 of 3")).toBeVisible()
    await expect(page.getByPlaceholder("Password")).toHaveCount(0)
  })

  test("Pressing Enter advances to the next step", async ({ page }) => {
    await page.goto("/admin")
    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(randomEmail())
    await page.getByPlaceholder("Email").press("Enter")

    await expect(page.getByText("Step 2 of 3")).toBeVisible()
    await expect(page.getByPlaceholder("Password").first()).toBeVisible()
  })

  test("Back preserves previously entered values", async ({ page }) => {
    await page.goto("/admin")
    await page.getByRole("button", { name: "Add User" }).click()

    const email = randomEmail()
    await page.getByPlaceholder("Email").fill(email)
    await page.getByPlaceholder("Full name").fill("Wizard User")
    await page.getByRole("button", { name: "Next" }).click()

    const password = randomPassword()
    await page.getByPlaceholder("Password").first().fill(password)
    await page.getByRole("button", { name: "Back" }).click()

    await expect(page.getByText("Step 1 of 3")).toBeVisible()
    await expect(page.getByPlaceholder("Email")).toHaveValue(email)
    await expect(page.getByPlaceholder("Full name")).toHaveValue("Wizard User")

    await page.getByRole("button", { name: "Next" }).click()
    await expect(page.getByPlaceholder("Password").first()).toHaveValue(
      password,
    )
  })

  test("Completed steps in the indicator are clickable", async ({ page }) => {
    await page.goto("/admin")

    await fillAddUserWizard(page, {
      email: randomEmail(),
      password: randomPassword(),
    })
    await expect(page.getByText("Step 3 of 3")).toBeVisible()

    await page.getByTestId("wizard-step-account").click()
    await expect(page.getByText("Step 1 of 3")).toBeVisible()

    // Future steps cannot be jumped to directly.
    await expect(page.getByTestId("wizard-step-permissions")).toBeDisabled()
  })

  test("Reopening the dialog starts from a clean first step", async ({
    page,
  }) => {
    await page.goto("/admin")

    await fillAddUserWizard(page, {
      email: randomEmail(),
      password: randomPassword(),
    })
    await page.getByRole("button", { name: "Cancel" }).click()
    await expect(page.getByRole("dialog")).not.toBeVisible()

    await page.getByRole("button", { name: "Add User" }).click()
    await expect(page.getByText("Step 1 of 3")).toBeVisible()
    await expect(page.getByPlaceholder("Email")).toHaveValue("")
  })
})

test.describe("Admin page access control", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("Non-superuser cannot access admin page", async ({ page }) => {
    const email = randomEmail()
    const password = randomPassword()

    await createUser({ email, password })
    await logInUser(page, email, password)

    await page.goto("/admin")

    await expect(page.getByRole("heading", { name: "Users" })).not.toBeVisible()
    await expect(page).not.toHaveURL(/\/admin/)
  })

  test("Superuser can access admin page", async ({ page }) => {
    await logInUser(page, firstSuperuser, firstSuperuserPassword)

    await page.goto("/admin")

    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()
  })
})
