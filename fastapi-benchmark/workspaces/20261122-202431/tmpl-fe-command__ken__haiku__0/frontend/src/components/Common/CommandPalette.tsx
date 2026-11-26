import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  type LucideIcon,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { useEffect, useState } from "react"

import { type Theme, useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

type Command = { id: string; title: string; icon: LucideIcon; run: () => void }

// Global Cmd/Ctrl+K palette. Commands are rebuilt each render (cheap, ~10 items).
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

  const go = (to: string) => () => navigate({ to })
  const theme = (value: Theme, title: string, icon: LucideIcon): Command => ({
    id: `theme-${value}`,
    title,
    icon,
    run: () => setTheme(value),
  })

  const commands: Command[] = [
    { id: "dashboard", title: "Go to Dashboard", icon: Home, run: go("/") },
    { id: "items", title: "Go to Items", icon: Briefcase, run: go("/items") },
    ...(user?.is_superuser
      ? [{ id: "admin", title: "Go to Admin", icon: Users, run: go("/admin") }]
      : []),
    {
      id: "settings",
      title: "Open User Settings",
      icon: Settings,
      run: go("/settings"),
    },
    theme("light", "Theme: Light", Sun),
    theme("dark", "Theme: Dark", Moon),
    theme("system", "Theme: System", Monitor),
    { id: "logout", title: "Log Out", icon: LogOut, run: logout },
  ]

  const needle = query.trim().toLowerCase()
  const matches = commands.filter((c) => c.title.toLowerCase().includes(needle))

  const close = () => {
    setOpen(false)
    setQuery("")
    setActive(0)
  }

  const choose = (c: Command) => {
    close()
    c.run()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        if (open) close()
        else setOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, matches.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === "Enter" && matches[active]) {
      e.preventDefault()
      choose(matches[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <Input
          autoFocus
          placeholder="Type a command..."
          aria-label="Search commands"
          className="h-12 rounded-none border-0 border-b px-4 shadow-none focus-visible:ring-0"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        <ul role="listbox" className="max-h-72 overflow-y-auto p-1">
          {matches.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              No commands found.
            </li>
          )}
          {matches.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(c)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              <c.icon className="size-4 text-muted-foreground" />
              {c.title}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
