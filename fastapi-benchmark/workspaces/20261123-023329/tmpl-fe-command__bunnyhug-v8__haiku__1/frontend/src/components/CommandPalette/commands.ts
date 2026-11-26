import type { Command } from "./rules"

export type ThemeChoice = "light" | "dark" | "system"

export interface CommandDeps {
  navigate: (path: string) => void
  setTheme: (theme: ThemeChoice) => void
  logout: () => void
  isSuperuser: boolean
}

/**
 * The palette's command registry. Each command only forwards to a callback
 * supplied by the composition root, so this file holds no I/O of its own.
 */
export function buildCommands(deps: CommandDeps): Command[] {
  const nav = (
    id: string,
    title: string,
    path: string,
    keywords: string[] = [],
  ): Command => ({
    id,
    title,
    group: "Navigation",
    keywords: [path, ...keywords],
    run: () => deps.navigate(path),
  })

  const theme = (choice: ThemeChoice, label: string): Command => ({
    id: `theme-${choice}`,
    title: `Theme: ${label}`,
    group: "Appearance",
    keywords: ["theme", "appearance", "color", "mode"],
    run: () => deps.setTheme(choice),
  })

  const commands: Command[] = [
    nav("go-dashboard", "Go to Dashboard", "/", ["home"]),
    nav("go-items", "Go to Items", "/items"),
    nav("go-settings", "Go to User Settings", "/settings", [
      "profile",
      "password",
      "account",
    ]),
  ]

  if (deps.isSuperuser) {
    commands.push(nav("go-admin", "Go to Admin", "/admin", ["users"]))
  }

  commands.push(
    theme("light", "Light"),
    theme("dark", "Dark"),
    theme("system", "System"),
    {
      id: "log-out",
      title: "Log Out",
      group: "Account",
      keywords: ["sign out", "logout", "exit"],
      run: () => deps.logout(),
    },
  )

  return commands
}
