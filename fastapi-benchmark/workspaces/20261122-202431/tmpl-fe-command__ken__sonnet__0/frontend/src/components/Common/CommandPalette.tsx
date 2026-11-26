import { useNavigate } from "@tanstack/react-router"
import { Briefcase, Home, Monitor, Moon, Settings, Sun, Users } from "lucide-react"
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

type Command = {
  id: string
  title: string
  icon: React.ComponentType<{ className?: string }>
  run: () => void
}

// ken: case-insensitive substring match; fine for a few dozen commands.
export function filterCommands<T extends { title: string }>(
  commands: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase()
  return q ? commands.filter((c) => c.title.toLowerCase().includes(q)) : commands
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user } = useAuth()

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
  ]
  const shown = filterCommands(commands, query)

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
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      const d = e.key === "ArrowDown" ? 1 : -1
      setActive((a) => (shown.length ? (a + d + shown.length) % shown.length : 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      exec(shown[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-0 p-0 sm:max-w-lg"
        onKeyDown={onKeyDown}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="command-list"
          placeholder="Type a command..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none"
        />
        <ul id="command-list" role="listbox" className="max-h-72 overflow-y-auto p-2">
          {shown.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">
              No results.
            </li>
          )}
          {shown.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => exec(c)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              <c.icon className="size-4" />
              {c.title}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
