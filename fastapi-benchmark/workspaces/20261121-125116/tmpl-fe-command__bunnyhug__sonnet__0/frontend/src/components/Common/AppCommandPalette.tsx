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
import { useCallback, useMemo, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import {
  type CommandItem,
  CommandPalette,
} from "@/components/ui/command-palette"
import useAuth from "@/hooks/useAuth"
import { useModHotkey } from "@/hooks/useHotkey"

/** Domain wiring: app commands fed into the generic palette. Opens with Cmd/Ctrl+K. */
export function AppCommandPalette() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const toggle = useCallback(() => setOpen((o) => !o), [])
  useModHotkey("k", toggle)

  const go = useCallback((to: string) => () => navigate({ to }), [navigate])

  const commands = useMemo<CommandItem[]>(
    () => [
      { id: "nav-dashboard", group: "Navigation", label: "Dashboard", icon: Home, onSelect: go("/") },
      { id: "nav-items", group: "Navigation", label: "Items", icon: Briefcase, onSelect: go("/items") },
      ...(user?.is_superuser
        ? [{ id: "nav-admin", group: "Navigation", label: "Admin", icon: Users, onSelect: go("/admin") }]
        : []),
      { id: "nav-settings", group: "Navigation", label: "User Settings", icon: Settings, keywords: ["profile", "password"], onSelect: go("/settings") },
      { id: "theme-light", group: "Theme", label: "Light theme", icon: Sun, keywords: ["appearance"], onSelect: () => setTheme("light") },
      { id: "theme-dark", group: "Theme", label: "Dark theme", icon: Moon, keywords: ["appearance"], onSelect: () => setTheme("dark") },
      { id: "theme-system", group: "Theme", label: "System theme", icon: Monitor, keywords: ["appearance"], onSelect: () => setTheme("system") },
      { id: "logout", group: "Account", label: "Log out", icon: LogOut, keywords: ["sign out"], onSelect: logout },
    ],
    [go, setTheme, logout, user?.is_superuser],
  )

  return <CommandPalette open={open} onOpenChange={setOpen} commands={commands} />
}
