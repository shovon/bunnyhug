import { Monitor, Moon, Settings, Sun } from "lucide-react"
import type { LucideIcon } from "lucide-react"

import { navItems } from "../Sidebar/navigation"

export type ThemeName = "light" | "dark" | "system"

export type Command = {
  id: string
  title: string
  group: string
  keywords: string[]
  icon?: LucideIcon
  run: () => void
}

export type CommandDeps = {
  isSuperuser: boolean | undefined
  navigate: (path: string) => void
  setTheme: (theme: ThemeName) => void
  logout: () => void
}

// Rule: which commands exist for this user, and what each does.
export function buildCommands(deps: CommandDeps): Command[] {
  const navigation: Command[] = [
    ...navItems(deps.isSuperuser).map(
      (item): Command => ({
        id: `nav:${item.path}`,
        title: `Go to ${item.title}`,
        group: "Navigation",
        keywords: [item.title, item.path],
        icon: item.icon,
        run: () => deps.navigate(item.path),
      })
    ),
    {
      id: "nav:/settings",
      title: "Go to Settings",
      group: "Navigation",
      keywords: ["Settings", "/settings", "profile", "password"],
      icon: Settings,
      run: () => deps.navigate("/settings"),
    },
  ]

  const THEMES: { theme: ThemeName; icon: LucideIcon }[] = [
    { theme: "light", icon: Sun },
    { theme: "dark", icon: Moon },
    { theme: "system", icon: Monitor },
  ]
  const themes: Command[] = THEMES.map(({ theme, icon }) => ({
    id: `theme:${theme}`,
    title: `Theme: ${theme[0].toUpperCase()}${theme.slice(1)}`,
    group: "Appearance",
    keywords: ["theme", "appearance", "mode", theme],
    icon,
    run: () => deps.setTheme(theme),
  }))

  const account: Command[] = [
    {
      id: "account:logout",
      title: "Log out",
      group: "Account",
      keywords: ["sign out", "logout", "exit"],
      run: () => deps.logout(),
    },
  ]

  return [...navigation, ...themes, ...account]
}

// Rule: a command matches when every query token appears somewhere in its
// title, group or keywords. Results whose title starts with the whole query
// rank first, then those that contain it; otherwise the original order holds.
export function matchCommands(commands: Command[], query: string): Command[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return commands

  const phrase = tokens.join(" ")
  const scored: { command: Command; score: number }[] = []

  for (const command of commands) {
    const title = command.title.toLowerCase()
    const haystack = [title, command.group, ...command.keywords]
      .join(" ")
      .toLowerCase()
    if (!tokens.every((token) => haystack.includes(token))) continue

    const score = title.startsWith(phrase) ? 2 : title.includes(phrase) ? 1 : 0
    scored.push({ command, score })
  }

  // Array.prototype.sort is stable, so equal scores keep their order.
  return scored.sort((a, b) => b.score - a.score).map((s) => s.command)
}
