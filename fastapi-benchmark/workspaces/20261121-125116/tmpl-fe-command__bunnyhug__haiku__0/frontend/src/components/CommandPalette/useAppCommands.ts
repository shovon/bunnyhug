import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { useMemo } from "react"

import { type Theme, useTheme } from "@/components/theme-provider"
import useAuth from "@/hooks/useAuth"
import type { Command } from "@/lib/commandPalette/types"

// Composition root for the palette's app-specific commands. The palette itself
// knows nothing about routes, themes or auth; it only receives this list.
export function useAppCommands(): Command[] {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  return useMemo(() => {
    const go = (to: "/" | "/items" | "/admin" | "/settings") => () =>
      navigate({ to })
    const applyTheme = (theme: Theme, icon: Command["icon"]): Command => ({
      id: `theme-${theme}`,
      title: `Switch to ${theme} theme`,
      group: "Appearance",
      keywords: ["theme", "appearance", "color", "mode"],
      icon,
      run: () => setTheme(theme),
    })

    const navigation: Command[] = [
      {
        id: "nav-dashboard",
        title: "Go to Dashboard",
        group: "Navigation",
        keywords: ["home"],
        icon: Home,
        run: go("/"),
      },
      {
        id: "nav-items",
        title: "Go to Items",
        group: "Navigation",
        keywords: ["list"],
        icon: Briefcase,
        run: go("/items"),
      },
      ...(user?.is_superuser
        ? [
            {
              id: "nav-admin",
              title: "Go to Admin",
              group: "Navigation",
              keywords: ["users"],
              icon: Users,
              run: go("/admin"),
            },
          ]
        : []),
      {
        id: "nav-settings",
        title: "Go to Settings",
        group: "Navigation",
        keywords: ["profile", "account", "preferences"],
        icon: Settings,
        run: go("/settings"),
      },
    ]

    const appearance: Command[] = [
      applyTheme("light", Sun),
      applyTheme("dark", Moon),
      applyTheme("system", Monitor),
    ]

    const account: Command[] = [
      {
        id: "account-logout",
        title: "Log out",
        group: "Account",
        keywords: ["sign out", "logout"],
        icon: LogOut,
        run: logout,
      },
    ]

    return [...navigation, ...appearance, ...account]
  }, [navigate, setTheme, user?.is_superuser, logout])
}

export default useAppCommands
