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
import { type KeyboardEvent, useEffect, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

type Command = {
  title: string
  icon: React.ComponentType<{ className?: string }>
  run: () => void
}

// Ctrl/Cmd+K toggles a searchable command menu. Mounted once in the authenticated layout.
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const commands: Command[] = [
    { title: "Dashboard", icon: Home, run: () => navigate({ to: "/" }) },
    { title: "Items", icon: Briefcase, run: () => navigate({ to: "/items" }) },
    ...(user?.is_superuser
      ? [{ title: "Admin", icon: Users, run: () => navigate({ to: "/admin" }) }]
      : []),
    { title: "Settings", icon: Settings, run: () => navigate({ to: "/settings" }) },
    { title: "Light theme", icon: Sun, run: () => setTheme("light") },
    { title: "Dark theme", icon: Moon, run: () => setTheme("dark") },
    { title: "System theme", icon: Monitor, run: () => setTheme("system") },
    { title: "Log out", icon: LogOut, run: logout },
  ]

  const q = query.trim().toLowerCase()
  const matches = commands.filter((c) => c.title.toLowerCase().includes(q))
  const index = Math.min(active, matches.length - 1)

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
        setQuery("")
        setActive(0)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const choose = (c: Command) => {
    setOpen(false)
    c.run()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive(Math.min(index + 1, matches.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive(Math.max(index - 1, 0))
    } else if (e.key === "Enter" && matches[index]) {
      e.preventDefault()
      choose(matches[index])
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        setQuery("")
        setActive(0)
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-md"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <Input
          autoFocus
          placeholder="Type a command..."
          className="h-12 rounded-b-none border-0 border-b shadow-none focus-visible:ring-0"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          aria-label="Search commands"
        />
        <ul role="listbox" className="max-h-72 overflow-y-auto p-1">
          {matches.map((c, i) => {
            const Icon = c.icon
            return (
              <li
                key={c.title}
                role="option"
                aria-selected={i === index}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(c)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm",
                  i === index && "bg-accent text-accent-foreground",
                )}
              >
                <Icon className="size-4 text-muted-foreground" />
                {c.title}
              </li>
            )
          })}
          {matches.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              No commands found
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
