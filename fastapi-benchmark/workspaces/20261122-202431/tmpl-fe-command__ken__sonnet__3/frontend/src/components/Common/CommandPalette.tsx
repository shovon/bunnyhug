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
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

type Command = { id: string; title: string; icon: LucideIcon; run: () => void }

// Opens with Cmd/Ctrl+K. Commands are a flat list; filter is a substring match.
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const go = (to: string) => () => navigate({ to })
  const commands: Command[] = [
    { id: "dashboard", title: "Go to Dashboard", icon: Home, run: go("/") },
    { id: "items", title: "Go to Items", icon: Briefcase, run: go("/items") },
    ...(user?.is_superuser
      ? [{ id: "admin", title: "Go to Admin", icon: Users, run: go("/admin") }]
      : []),
    {
      id: "settings",
      title: "Go to User Settings",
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
  const shown = commands.filter((c) => c.title.toLowerCase().includes(q))
  const sel = Math.min(active, Math.max(shown.length - 1, 0))

  const onOpenChange = (o: boolean) => {
    setOpen(o)
    setQuery("")
    setActive(0)
  }

  const exec = (c: Command | undefined) => {
    if (!c) return
    onOpenChange(false)
    c.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((sel + 1) % Math.max(shown.length, 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((sel - 1 + shown.length) % Math.max(shown.length, 1))
    } else if (e.key === "Enter") {
      e.preventDefault()
      exec(shown[sel])
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 p-0"
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Type to search commands, arrow keys to move, Enter to run.
        </DialogDescription>
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          placeholder="Type a command..."
          aria-label="Search commands"
          className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none"
        />
        <ul role="listbox" className="max-h-72 overflow-y-auto p-2">
          {shown.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">
              No results.
            </li>
          )}
          {shown.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === sel}
              onMouseMove={() => setActive(i)}
              onClick={() => exec(c)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                i === sel && "bg-accent text-accent-foreground",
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
