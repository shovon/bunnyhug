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

import { type Command, CommandPalette } from "@/components/ui/command-palette"
import { useTheme } from "@/components/theme-provider"
import useAuth from "@/hooks/useAuth"
import { useModHotkey } from "@/hooks/useHotkey"

export function AppCommandPalette() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const toggle = useCallback(() => setOpen((o) => !o), [])
  useModHotkey("k", toggle)

  const isSuperuser = user?.is_superuser

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => navigate({ to })
    return [
      { id: "dashboard", title: "Go to Dashboard", icon: Home, run: go("/") },
      {
        id: "items",
        title: "Go to Items",
        icon: Briefcase,
        run: go("/items"),
      },
      ...(isSuperuser
        ? [
            {
              id: "admin",
              title: "Go to Admin",
              icon: Users,
              keywords: ["users"],
              run: go("/admin"),
            },
          ]
        : []),
      {
        id: "settings",
        title: "Go to User Settings",
        icon: Settings,
        keywords: ["profile", "password", "account"],
        run: go("/settings"),
      },
      {
        id: "theme-light",
        title: "Theme: Light",
        icon: Sun,
        run: () => setTheme("light"),
      },
      {
        id: "theme-dark",
        title: "Theme: Dark",
        icon: Moon,
        run: () => setTheme("dark"),
      },
      {
        id: "theme-system",
        title: "Theme: System",
        icon: Monitor,
        run: () => setTheme("system"),
      },
      {
        id: "logout",
        title: "Log Out",
        icon: LogOut,
        keywords: ["sign out"],
        run: logout,
      },
    ]
  }, [navigate, isSuperuser, setTheme, logout])

  return <CommandPalette commands={commands} open={open} onOpenChange={setOpen} />
}
