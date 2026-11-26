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

  const go = (to: string) => () => navigate({ to })
  const commands: Command[] = [
    { id: "nav-dashboard", title: "Dashboard", group: "Navigation", icon: Home, run: go("/") },
    { id: "nav-items", title: "Items", group: "Navigation", icon: Briefcase, run: go("/items") },
    { id: "nav-settings", title: "User Settings", group: "Navigation", icon: Settings, run: go("/settings") },
    ...(user?.is_superuser
      ? [{ id: "nav-admin", title: "Admin", group: "Navigation", icon: Users, run: go("/admin") }]
      : []),
    { id: "theme-light", title: "Light theme", group: "Theme", icon: Sun, run: () => setTheme("light") },
    { id: "theme-dark", title: "Dark theme", group: "Theme", icon: Moon, run: () => setTheme("dark") },
    { id: "theme-system", title: "System theme", group: "Theme", icon: Monitor, run: () => setTheme("system") },
    { id: "logout", title: "Log out", group: "Account", icon: LogOut, run: logout },
  ]

  // ken: substring scan over ~10 commands; fuzzy ranking only if the list grows past what a substring finds
  const q = query.trim().toLowerCase()
  const results = commands.filter(
    (c) =>
      c.title.toLowerCase().includes(q) || c.group.toLowerCase().includes(q),
  )
  const current = Math.min(active, Math.max(results.length - 1, 0))

  const setOpenAndReset = (o: boolean) => {
    setOpen(o)
    if (!o) {
      setQuery("")
      setActive(0)
    }
  }

  const execute = (c: Command | undefined) => {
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
      execute(results[current])
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground gap-2"
        onClick={() => setOpenAndReset(true)}
        data-testid="command-palette-button"
      >
        <Search className="size-4" />
        <span className="hidden sm:inline">Search commands...</span>
        <kbd className="hidden sm:inline rounded border bg-muted px-1.5 font-mono text-[10px]">
          {/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K"}
        </kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpenAndReset}>
        <DialogContent
          showCloseButton={false}
          className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
          data-testid="command-palette"
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Type to search commands. Use arrow keys to move and Enter to run.
          </DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="command-palette-list"
              aria-activedescendant={
                results[current] ? `cmd-${results[current].id}` : undefined
              }
              placeholder="Type a command or search..."
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onInputKey}
            />
          </div>
          <div
            id="command-palette-list"
            role="listbox"
            className="max-h-80 overflow-y-auto p-1"
          >
            {results.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No results found.
              </p>
            )}
            {results.map((c, i) => (
              <div key={c.id}>
                {(i === 0 || results[i - 1].group !== c.group) && (
                  <div className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                    {c.group}
                  </div>
                )}
                <div
                  id={`cmd-${c.id}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === current}
                  ref={(el) => {
                    if (i === current) el?.scrollIntoView({ block: "nearest" })
                  }}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                    i === current && "bg-accent text-accent-foreground",
                  )}
                  onMouseMove={() => i !== current && setActive(i)}
                  onClick={() => execute(c)}
                >
                  <c.icon className="size-4 text-muted-foreground" />
                  {c.title}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

export default CommandPalette
