import type { Command } from "./commands"

// Composition of the app's commands from the capabilities the caller supplies.
// Pure: every effect goes through the injected functions, so this is testable
// without a router, a theme provider, or the auth hook.

export type ThemeName = "light" | "dark" | "system"

export type AppCommandDeps = {
  navigate: (path: string) => void
  setTheme: (theme: ThemeName) => void
  logout: () => void
  isSuperuser: boolean
}

export function buildAppCommands(deps: AppCommandDeps): Command[] {
  const navigation: Command[] = [
    {
      id: "nav:dashboard",
      title: "Dashboard",
      group: "Navigation",
      keywords: ["home"],
      run: () => deps.navigate("/"),
    },
    {
      id: "nav:items",
      title: "Items",
      group: "Navigation",
      keywords: ["list", "go to items"],
      run: () => deps.navigate("/items"),
    },
    ...(deps.isSuperuser
      ? [
          {
            id: "nav:admin",
            title: "Admin",
            group: "Navigation",
            keywords: ["users", "manage"],
            run: () => deps.navigate("/admin"),
          },
        ]
      : []),
    {
      id: "nav:settings",
      title: "User settings",
      group: "Navigation",
      keywords: ["profile", "password", "account"],
      run: () => deps.navigate("/settings"),
    },
  ]

  const appearance: Command[] = [
    {
      id: "theme:light",
      title: "Light theme",
      group: "Appearance",
      keywords: ["theme", "mode", "bright"],
      run: () => deps.setTheme("light"),
    },
    {
      id: "theme:dark",
      title: "Dark theme",
      group: "Appearance",
      keywords: ["theme", "mode"],
      run: () => deps.setTheme("dark"),
    },
    {
      id: "theme:system",
      title: "System theme",
      group: "Appearance",
      keywords: ["theme", "mode", "auto", "os"],
      run: () => deps.setTheme("system"),
    },
  ]

  const account: Command[] = [
    {
      id: "account:logout",
      title: "Log out",
      group: "Account",
      keywords: ["logout", "sign out", "signout"],
      run: () => deps.logout(),
    },
  ]

  return [...navigation, ...appearance, ...account]
}
