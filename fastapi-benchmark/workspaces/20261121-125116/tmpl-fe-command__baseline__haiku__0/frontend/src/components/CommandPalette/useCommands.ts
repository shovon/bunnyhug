import { useNavigate } from "@tanstack/react-router"
import { Briefcase, Home, LogOut, Monitor, Moon, Settings, Sun, Users } from "lucide-react"
import { useMemo } from "react"

import { useTheme } from "@/components/theme-provider"
import useAuth from "@/hooks/useAuth"
import type { Command } from "./search"

/** Builds the list of commands available to the signed-in user. */
export function useCommands(): Command[] {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()
  const isSuperuser = Boolean(user?.is_superuser)

  return useMemo(() => {
    const navigation: Command[] = [
      {
        id: "nav:dashboard",
        title: "Go to Dashboard",
        group: "Navigation",
        icon: Home,
        keywords: ["home"],
        perform: () => navigate({ to: "/" }),
      },
      {
        id: "nav:items",
        title: "Go to Items",
        group: "Navigation",
        icon: Briefcase,
        keywords: ["list", "inventory"],
        perform: () => navigate({ to: "/items" }),
      },
      {
        id: "nav:settings",
        title: "Go to User Settings",
        group: "Navigation",
        icon: Settings,
        keywords: ["profile", "account", "password"],
        perform: () => navigate({ to: "/settings" }),
      },
    ]

    if (isSuperuser) {
      navigation.push({
        id: "nav:admin",
        title: "Go to Admin",
        group: "Navigation",
        icon: Users,
        keywords: ["users", "manage"],
        perform: () => navigate({ to: "/admin" }),
      })
    }

    const appearance: Command[] = [
      {
        id: "theme:light",
        title: "Use light theme",
        group: "Appearance",
        icon: Sun,
        keywords: ["theme", "light mode", "bright"],
        perform: () => setTheme("light"),
      },
      {
        id: "theme:dark",
        title: "Use dark theme",
        group: "Appearance",
        icon: Moon,
        keywords: ["theme", "dark mode"],
        perform: () => setTheme("dark"),
      },
      {
        id: "theme:system",
        title: "Use system theme",
        group: "Appearance",
        icon: Monitor,
        keywords: ["theme", "auto", "os"],
        perform: () => setTheme("system"),
      },
    ]

    const account: Command[] = [
      {
        id: "account:logout",
        title: "Log out",
        group: "Account",
        icon: LogOut,
        keywords: ["sign out", "logout", "signout"],
        perform: () => logout(),
      },
    ]

    return [...navigation, ...appearance, ...account]
  }, [navigate, setTheme, logout, isSuperuser])
}
