import { useNavigate } from "@tanstack/react-router"
import { LogOut, Monitor, Moon, Settings, Sun } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { getNavItems } from "@/components/Sidebar/navItems"
import useAuth from "@/hooks/useAuth"
import type { Command } from "@/lib/commandSearch"

/**
 * Composition point for the app's command list. Pulls navigation, theme, and
 * account actions from their existing sources; the palette itself knows none
 * of them.
 */
export function useAppCommands(): Command[] {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

  const navigationCommands: Command[] = getNavItems(user?.is_superuser).map(
    (item) => ({
      id: `nav:${item.path}`,
      title: `Go to ${item.title}`,
      group: "Navigation",
      keywords: [item.title],
      icon: item.icon,
      run: () => {
        void navigate({ to: item.path })
      },
    }),
  )

  const themeCommands: Command[] = [
    {
      id: "theme:light",
      title: "Use light theme",
      group: "Appearance",
      keywords: ["theme", "light mode", "bright"],
      icon: Sun,
      run: () => setTheme("light"),
    },
    {
      id: "theme:dark",
      title: "Use dark theme",
      group: "Appearance",
      keywords: ["theme", "dark mode"],
      icon: Moon,
      run: () => setTheme("dark"),
    },
    {
      id: "theme:system",
      title: "Use system theme",
      group: "Appearance",
      keywords: ["theme", "auto", "os"],
      icon: Monitor,
      run: () => setTheme("system"),
    },
  ]

  const accountCommands: Command[] = [
    {
      id: "account:settings",
      title: "Open user settings",
      group: "Account",
      keywords: ["profile", "password", "account", "preferences"],
      icon: Settings,
      run: () => {
        void navigate({ to: "/settings" })
      },
    },
    {
      id: "account:logout",
      title: "Log out",
      group: "Account",
      keywords: ["sign out", "logout", "exit"],
      icon: LogOut,
      run: () => logout(),
    },
  ]

  return [...navigationCommands, ...themeCommands, ...accountCommands]
}
