import { expect, test } from "@playwright/test"
import {
  buildAppCommands,
  type AppCommandDeps,
} from "../src/lib/commandPalette/buildAppCommands"
import { type Command, filterCommands } from "../src/lib/commandPalette/commands"

const noop = () => {}

const sample: Command[] = [
  { id: "a", title: "Go to Items", group: "Navigation", run: noop },
  { id: "b", title: "Dashboard", group: "Navigation", keywords: ["home"], run: noop },
  { id: "c", title: "Dark theme", group: "Appearance", keywords: ["mode"], run: noop },
  { id: "d", title: "Items", group: "Navigation", run: noop },
]

const ids = (commands: Command[]) => commands.map((c) => c.id)

test.describe("filterCommands", () => {
  test("empty query returns every command in original order", () => {
    expect(ids(filterCommands(sample, "   "))).toEqual(["a", "b", "c", "d"])
  })

  test("every token must match title, group or keywords", () => {
    expect(ids(filterCommands(sample, "navigation items"))).toEqual(["a", "d"])
    expect(ids(filterCommands(sample, "items zzz"))).toEqual([])
  })

  test("matches keywords and group names", () => {
    expect(ids(filterCommands(sample, "home"))).toEqual(["b"])
    expect(ids(filterCommands(sample, "appearance"))).toEqual(["c"])
  })

  test("ranks title prefix above title substring above token-only match", () => {
    // "items": "Items" (prefix, 3) outranks "Go to Items" (substring, 2).
    expect(ids(filterCommands(sample, "items"))).toEqual(["d", "a"])
  })

  test("is case-insensitive", () => {
    expect(ids(filterCommands(sample, "DASHBOARD"))).toEqual(["b"])
  })
})

test.describe("buildAppCommands", () => {
  const makeDeps = (overrides: Partial<AppCommandDeps> = {}) => {
    const calls: string[] = []
    const deps: AppCommandDeps = {
      navigate: (path) => calls.push(`navigate:${path}`),
      setTheme: (theme) => calls.push(`theme:${theme}`),
      logout: () => calls.push("logout"),
      isSuperuser: false,
      ...overrides,
    }
    return { deps, calls }
  }
  const find = (commands: Command[], id: string) => {
    const command = commands.find((c) => c.id === id)
    if (!command) throw new Error(`missing command ${id}`)
    return command
  }

  test("omits Admin for non-superusers and includes it for superusers", () => {
    const regular = buildAppCommands(makeDeps().deps)
    const superuser = buildAppCommands(makeDeps({ isSuperuser: true }).deps)
    expect(regular.some((c) => c.id === "nav:admin")).toBe(false)
    expect(superuser.some((c) => c.id === "nav:admin")).toBe(true)
  })

  test("navigation commands call navigate with their route", () => {
    const { deps, calls } = makeDeps({ isSuperuser: true })
    const commands = buildAppCommands(deps)
    find(commands, "nav:items").run()
    find(commands, "nav:settings").run()
    find(commands, "nav:admin").run()
    expect(calls).toEqual([
      "navigate:/items",
      "navigate:/settings",
      "navigate:/admin",
    ])
  })

  test("theme commands call setTheme with the matching theme", () => {
    const { deps, calls } = makeDeps()
    const commands = buildAppCommands(deps)
    find(commands, "theme:light").run()
    find(commands, "theme:dark").run()
    find(commands, "theme:system").run()
    expect(calls).toEqual(["theme:light", "theme:dark", "theme:system"])
  })

  test("log out calls logout", () => {
    const { deps, calls } = makeDeps()
    find(buildAppCommands(deps), "account:logout").run()
    expect(calls).toEqual(["logout"])
  })

  test("'sign out' finds the log out command", () => {
    const commands = buildAppCommands(makeDeps().deps)
    expect(ids(filterCommands(commands, "sign out"))).toEqual(["account:logout"])
  })
})

test.describe("command palette in the browser", () => {
  test("Ctrl/Cmd+K opens the palette, and Enter runs the top match", async ({
    page,
  }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")

    const input = page.getByTestId("command-palette-input")
    await expect(input).toBeVisible()
    await input.fill("items")
    await page.keyboard.press("Enter")

    await expect(page).toHaveURL(/\/items$/)
    await expect(input).toBeHidden()
  })

  test("Escape closes the palette without navigating", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("command-palette-trigger").click()

    const input = page.getByTestId("command-palette-input")
    await expect(input).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(input).toBeHidden()
    await expect(page).toHaveURL(/\/$/)
  })

  test("Arrow keys move the selection and the palette shows no-match state", async ({
    page,
  }) => {
    await page.goto("/")
    await page.keyboard.press("ControlOrMeta+k")

    const input = page.getByTestId("command-palette-input")
    await input.fill("zzzz-no-such-command")
    await expect(page.getByText("No results")).toBeVisible()

    await input.fill("theme")
    const options = page.getByTestId("command-palette-item")
    await expect(options.first()).toHaveAttribute("aria-selected", "true")
    await page.keyboard.press("ArrowDown")
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true")
  })
})
