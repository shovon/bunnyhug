import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  Monitor,
  Moon,
  Search,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { useEffect, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

type Command = {
  label: string
  icon: React.ElementType
  run: () => void
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const commands: Command[] = [
    { label: "Go to Dashboard", icon: Home, run: () => navigate({ to: "/" }) },
    { label: "Go to Items", icon: Briefcase, run: () => navigate({ to: "/items" }) },
    ...(user?.is_superuser
      ? [{ label: "Go to Admin", icon: Users, run: () => navigate({ to: "/admin" }) }]
      : []),
    { label: "Go to Settings", icon: Settings, run: () => navigate({ to: "/settings" }) },
    { label: "Theme: Light", icon: Sun, run: () => setTheme("light") },
    { label: "Theme: Dark", icon: Moon, run: () => setTheme("dark") },
    { label: "Theme: System", icon: Monitor, run: () => setTheme("system") },
    { label: "Log out", icon: LogOut, run: logout },
  ]

  const q = query.trim().toLowerCase()
  const results = commands.filter((c) => c.label.toLowerCase().includes(q))

  const onOpenChange = (o: boolean) => {
    setOpen(o)
    setQuery("")
    setActive(0)
  }

  const execute = (cmd?: Command) => {
    if (!cmd) return
    onOpenChange(false)
    cmd.run()
  }

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (!results.length) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => (a + 1) % results.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => (a - 1 + results.length) % results.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(results[active])
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <Search />
        Search commands
        <kbd className="ml-2 rounded border px-1 text-xs">⌘K</kbd>
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false} className="gap-0 p-0">
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Search for a command to run
          </DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 text-muted-foreground" />
            <input
              role="combobox"
              aria-expanded
              aria-controls="command-palette-list"
              aria-activedescendant={
                results.length ? `command-${active}` : undefined
              }
              aria-label="Search commands"
              placeholder="Type a command..."
              className="h-11 w-full bg-transparent text-sm outline-none"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onInputKeyDown}
            />
          </div>
          <ul
            id="command-palette-list"
            role="listbox"
            className="max-h-80 overflow-y-auto p-1"
          >
            {results.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                No results found.
              </li>
            )}
            {results.map((cmd, i) => (
              <li
                key={cmd.label}
                id={`command-${i}`}
                role="option"
                aria-selected={i === active}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                  i === active && "bg-accent text-accent-foreground",
                )}
                onMouseMove={() => setActive(i)}
                onClick={() => execute(cmd)}
              >
                <cmd.icon className="size-4" />
                {cmd.label}
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
