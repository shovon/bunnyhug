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
  id: string
  title: string
  group: string
  icon: React.FC<React.SVGProps<SVGSVGElement>>
  run: () => void
}

// ken: linear substring scan over a handful of commands; fuzzy match if the list grows past what fits on screen
export function filterCommands(commands: Command[], query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return commands
  return commands.filter((c) =>
    `${c.group} ${c.title}`.toLowerCase().includes(q),
  )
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
        setQuery("")
        setActive(0)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const go = (to: string) => () => navigate({ to })
  const commands: Command[] = [
    { id: "nav-home", group: "Go to", title: "Dashboard", icon: Home, run: go("/") },
    { id: "nav-items", group: "Go to", title: "Items", icon: Briefcase, run: go("/items") },
    ...(user?.is_superuser
      ? [{ id: "nav-admin", group: "Go to", title: "Admin", icon: Users, run: go("/admin") }]
      : []),
    { id: "nav-settings", group: "Go to", title: "User Settings", icon: Settings, run: go("/settings") },
    { id: "theme-light", group: "Theme", title: "Light", icon: Sun, run: () => setTheme("light") },
    { id: "theme-dark", group: "Theme", title: "Dark", icon: Moon, run: () => setTheme("dark") },
    { id: "theme-system", group: "Theme", title: "System", icon: Monitor, run: () => setTheme("system") },
    { id: "logout", group: "Account", title: "Log out", icon: LogOut, run: logout },
  ]

  const results = filterCommands(commands, query)
  const current = Math.min(active, Math.max(results.length - 1, 0))

  const setOpenAndReset = (o: boolean) => {
    setOpen(o)
    if (!o) {
      setQuery("")
      setActive(0)
    }
  }

  const exec = (c: Command | undefined) => {
    if (!c) return
    setOpenAndReset(false)
    c.run()
  }

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const n = results.length
    if (e.key === "ArrowDown" && n) {
      e.preventDefault()
      setActive((current + 1) % n)
    } else if (e.key === "ArrowUp" && n) {
      e.preventDefault()
      setActive((current - 1 + n) % n)
    } else if (e.key === "Enter") {
      e.preventDefault()
      exec(results[current])
    }
  }

  useEffect(() => {
    document
      .getElementById(`cmd-${results[current]?.id}`)
      ?.scrollIntoView({ block: "nearest" })
  })

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground"
        onClick={() => setOpen(true)}
        data-testid="command-palette-button"
      >
        <Search />
        <span className="hidden sm:inline">Search commands…</span>
        <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">
          ⌘K
        </kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpenAndReset}>
        <DialogContent
          showCloseButton={false}
          className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Type to search for a command. Use arrow keys to move and Enter to
            run.
          </DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            {/* biome-ignore lint/a11y/noAutofocus: palette opens to type */}
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls="command-list"
              aria-activedescendant={
                results[current] ? `cmd-${results[current].id}` : undefined
              }
              placeholder="Type a command or search…"
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onInputKey}
            />
          </div>
          <ul
            id="command-list"
            role="listbox"
            aria-label="Commands"
            className="max-h-80 overflow-y-auto p-1"
          >
            {results.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                No results found.
              </li>
            )}
            {results.map((c, i) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard is handled by the combobox input via aria-activedescendant
              <li
                key={c.id}
                id={`cmd-${c.id}`}
                role="option"
                aria-selected={i === current}
                onMouseMove={() => setActive(i)}
                onClick={() => exec(c)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                  i === current && "bg-accent text-accent-foreground",
                )}
              >
                <c.icon className="size-4 text-muted-foreground" />
                <span>{c.title}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {c.group}
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}

export default CommandPalette
