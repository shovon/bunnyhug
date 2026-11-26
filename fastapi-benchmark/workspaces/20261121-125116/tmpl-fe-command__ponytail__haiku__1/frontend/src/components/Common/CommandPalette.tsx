import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  type LucideIcon,
  Monitor,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { useEffect, useState } from "react"

import { useTheme } from "@/components/theme-provider"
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

// Opens with Cmd/Ctrl+K. Commands are rebuilt each render, so they always see current user and theme.
export function CommandPalette() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  useEffect(() => {
    if (!open) {
      setQuery("")
      setActive(0)
    }
  }, [open])

  const go = (to: string) => () => navigate({ to })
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
    { id: "light", title: "Theme: Light", icon: Sun, run: () => setTheme("light") },
    { id: "dark", title: "Theme: Dark", icon: Moon, run: () => setTheme("dark") },
    {
      id: "system",
      title: "Theme: System",
      icon: Monitor,
      run: () => setTheme("system"),
    },
    { id: "logout", title: "Log Out", icon: LogOut, run: logout },
  ]

  const q = query.trim().toLowerCase()
  const matches = commands.filter((c) => c.title.toLowerCase().includes(q))
  const index = Math.min(active, Math.max(matches.length - 1, 0))

  const runAt = (i: number) => {
    const command = matches[i]
    if (!command) return
    setOpen(false)
    command.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" && matches.length) {
      e.preventDefault()
      setActive((index + 1) % matches.length)
    } else if (e.key === "ArrowUp" && matches.length) {
      e.preventDefault()
      setActive((index - 1 + matches.length) % matches.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      runAt(index)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-md"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it
        </DialogDescription>
        <Input
          autoFocus
          aria-label="Search commands"
          placeholder="Type a command..."
          className="h-12 rounded-none border-0 border-b shadow-none focus-visible:ring-0"
          data-testid="command-palette-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        <ul className="max-h-72 overflow-y-auto p-2" role="listbox">
          {matches.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === index}
              data-testid={`command-${c.id}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => runAt(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm",
                i === index && "bg-accent text-accent-foreground",
              )}
            >
              <c.icon className="size-4 text-muted-foreground" />
              {c.title}
            </li>
          ))}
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
