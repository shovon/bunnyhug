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
import type { LucideIcon } from "lucide-react"

import type { Theme } from "@/components/theme-provider"

export type Command = {
  id: string
  title: string
  group: string
  keywords?: readonly string[]
  icon?: LucideIcon
  run: () => void
}

/**
 * The capabilities the logged-in layout exposes to the palette.
 * Supplied by the composition root; this module performs no I/O itself.
 */
export type LayoutCommandDeps = {
  navigate: (path: string) => void
  setTheme: (theme: Theme) => void
  logout: () => void
  isSuperuser: boolean
}

export function buildLayoutCommands(deps: LayoutCommandDeps): Command[] {
  const navigation: Command[] = [
    {
      id: "nav.dashboard",
      title: "Go to Dashboard",
      group: "Navigation",
      keywords: ["home"],
      icon: Home,
      run: () => deps.navigate("/"),
    },
    {
      id: "nav.items",
      title: "Go to Items",
      group: "Navigation",
      keywords: ["list", "records"],
      icon: Briefcase,
      run: () => deps.navigate("/items"),
    },
    {
      id: "nav.settings",
      title: "Go to User Settings",
      group: "Navigation",
      keywords: ["profile", "account", "password"],
      icon: Settings,
      run: () => deps.navigate("/settings"),
    },
  ]

  const admin: Command[] = deps.isSuperuser
    ? [
        {
          id: "nav.admin",
          title: "Go to Admin",
          group: "Navigation",
          keywords: ["users"],
          icon: Users,
          run: () => deps.navigate("/admin"),
        },
      ]
    : []

  const appearance: Command[] = [
    {
      id: "theme.light",
      title: "Use Light theme",
      group: "Appearance",
      keywords: ["bright"],
      icon: Sun,
      run: () => deps.setTheme("light"),
    },
    {
      id: "theme.dark",
      title: "Use Dark theme",
      group: "Appearance",
      keywords: ["night"],
      icon: Moon,
      run: () => deps.setTheme("dark"),
    },
    {
      id: "theme.system",
      title: "Use System theme",
      group: "Appearance",
      keywords: ["auto", "os"],
      icon: Monitor,
      run: () => deps.setTheme("system"),
    },
  ]

  const account: Command[] = [
    {
      id: "account.logout",
      title: "Log out",
      group: "Account",
      keywords: ["sign out", "logout"],
      icon: LogOut,
      run: () => deps.logout(),
    },
  ]

  return [...navigation, ...admin, ...appearance, ...account]
}
