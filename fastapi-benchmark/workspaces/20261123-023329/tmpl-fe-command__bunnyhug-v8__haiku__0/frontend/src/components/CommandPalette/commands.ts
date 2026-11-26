import { type LucideIcon, LogOut, Monitor, Moon, Settings, Sun } from "lucide-react"

import type { Theme } from "@/components/theme-provider"
import { navItemsFor } from "@/components/Sidebar/navigation"
import type { Command } from "./search"

export type CommandDeps = {
  navigate: (path: string) => void
  logout: () => void
  setTheme: (theme: Theme) => void
  isSuperuser: boolean | undefined
}

// Builds the full command list. The palette is the only caller; the rules it
// encodes (which pages exist, who sees Admin) come from the owning modules.
export function buildCommands(deps: CommandDeps): Command[] {
  const navigation: Command[] = navItemsFor(deps.isSuperuser).map((item) => ({
    id: `nav:${item.path}`,
    title: `Go to ${item.title}`,
    group: "Navigation",
    keywords: [item.title],
    icon: item.icon,
    run: () => deps.navigate(item.path),
  }))

  const THEMES: { theme: Theme; label: string; icon: LucideIcon }[] = [
    { theme: "light", label: "Light", icon: Sun },
    { theme: "dark", label: "Dark", icon: Moon },
    { theme: "system", label: "System", icon: Monitor },
  ]
  const themes: Command[] = THEMES.map(({ theme, label, icon }) => ({
    id: `theme:${theme}`,
    title: `${label} theme`,
    group: "Appearance",
    keywords: ["theme", "appearance", "mode", `${label.toLowerCase()} mode`],
    icon,
    run: () => deps.setTheme(theme),
  }))

  return [
    ...navigation,
    {
      id: "nav:/settings",
      title: "Go to User Settings",
      group: "Navigation",
      keywords: ["settings", "profile", "account", "password"],
      icon: Settings,
      run: () => deps.navigate("/settings"),
    },
    ...themes,
    {
      id: "account:logout",
      title: "Log out",
      group: "Account",
      keywords: ["sign out", "logout", "signout"],
      icon: LogOut,
      run: () => deps.logout(),
    },
  ]
}
