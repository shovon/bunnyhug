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

import {
  CommandPalette,
  type PaletteCommand,
} from "@/components/ui/command-palette"
import { useTheme } from "@/components/theme-provider"
import useAuth from "@/hooks/useAuth"
import { useModHotkey } from "@/hooks/useHotkey"

/** Wires app-specific commands into the generic palette; opens on Cmd/Ctrl+K. */
export function AppCommandPalette() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const toggle = useCallback(() => setOpen((o) => !o), [])
  useModHotkey("k", toggle)

  const commands = useMemo<PaletteCommand[]>(() => {
    const go = (to: string) => () => navigate({ to })
    return [
      { id: "dashboard", title: "Go to Dashboard", icon: Home, keywords: ["home"], onSelect: go("/") },
      { id: "items", title: "Go to Items", icon: Briefcase, onSelect: go("/items") },
      ...(user?.is_superuser
        ? [{ id: "admin", title: "Go to Admin", icon: Users, keywords: ["users"], onSelect: go("/admin") }]
        : []),
      { id: "settings", title: "Go to User Settings", icon: Settings, keywords: ["profile", "password"], onSelect: go("/settings") },
      { id: "theme-light", title: "Theme: Light", icon: Sun, keywords: ["appearance"], onSelect: () => setTheme("light") },
      { id: "theme-dark", title: "Theme: Dark", icon: Moon, keywords: ["appearance"], onSelect: () => setTheme("dark") },
      { id: "theme-system", title: "Theme: System", icon: Monitor, keywords: ["appearance"], onSelect: () => setTheme("system") },
      { id: "logout", title: "Log Out", icon: LogOut, keywords: ["sign out"], onSelect: logout },
    ]
  }, [navigate, setTheme, user?.is_superuser, logout])

  return (
    <CommandPalette open={open} onOpenChange={setOpen} commands={commands} />
  )
}
