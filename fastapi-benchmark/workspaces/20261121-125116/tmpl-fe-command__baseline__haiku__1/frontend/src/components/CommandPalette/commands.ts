import type { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react"

import type { Theme } from "@/components/theme-provider"

export interface Command {
  id: string
  title: string
  group: string
  icon: LucideIcon
  keywords?: string[]
  perform: () => void
}

export interface CommandDeps {
  navigate: ReturnType<typeof useNavigate>
  setTheme: (theme: Theme) => void
  logout: () => void
  isSuperuser: boolean
}

/**
 * Builds the full list of commands available to the current user.
 * Commands are returned in display order; groups must be contiguous.
 */
export function buildCommands({
  navigate,
  setTheme,
  logout,
  isSuperuser,
}: CommandDeps): Command[] {
  const navigation: Command[] = [
    {
      id: "nav-dashboard",
      title: "Go to Dashboard",
      group: "Navigation",
      icon: Home,
      keywords: ["home", "overview"],
      perform: () => navigate({ to: "/" }),
    },
    {
      id: "nav-items",
      title: "Go to Items",
      group: "Navigation",
      icon: Briefcase,
      keywords: ["list", "records"],
      perform: () => navigate({ to: "/items" }),
    },
  ]

  if (isSuperuser) {
    navigation.push({
      id: "nav-admin",
      title: "Go to Admin",
      group: "Navigation",
      icon: Users,
      keywords: ["users", "superuser"],
      perform: () => navigate({ to: "/admin" }),
    })
  }

  const appearance: Command[] = [
    {
      id: "theme-light",
      title: "Use light theme",
      group: "Appearance",
      icon: Sun,
      keywords: ["theme", "light mode", "bright"],
      perform: () => setTheme("light"),
    },
    {
      id: "theme-dark",
      title: "Use dark theme",
      group: "Appearance",
      icon: Moon,
      keywords: ["theme", "dark mode"],
      perform: () => setTheme("dark"),
    },
    {
      id: "theme-system",
      title: "Use system theme",
      group: "Appearance",
      icon: Monitor,
      keywords: ["theme", "system", "auto", "os"],
      perform: () => setTheme("system"),
    },
  ]

  const account: Command[] = [
    {
      id: "account-settings",
      title: "Open User Settings",
      group: "Account",
      icon: Settings,
      keywords: ["profile", "password", "account", "preferences"],
      perform: () => navigate({ to: "/settings" }),
    },
    {
      id: "account-logout",
      title: "Log out",
      group: "Account",
      icon: LogOut,
      keywords: ["sign out", "logout", "exit"],
      perform: () => logout(),
    },
  ]

  return [...navigation, ...appearance, ...account]
}

/**
 * Case-insensitive filter. Every whitespace-separated term in the query must
 * appear somewhere in the command's title, group, or keywords. Input order is
 * preserved so that groups remain contiguous.
 */
export function filterCommands(commands: Command[], query: string): Command[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return commands

  return commands.filter((command) => {
    const haystack = [command.title, command.group, ...(command.keywords ?? [])]
      .join(" ")
      .toLowerCase()
    return terms.every((term) => haystack.includes(term))
  })
}
