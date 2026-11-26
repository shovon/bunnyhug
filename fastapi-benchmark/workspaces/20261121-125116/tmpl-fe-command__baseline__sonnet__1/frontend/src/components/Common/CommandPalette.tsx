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
import { type ComponentType, useEffect, useMemo, useRef, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

export interface PaletteCommand {
  id: string
  label: string
  group: string
  icon: ComponentType<{ className?: string }>
  keywords?: string[]
  run: () => void
}

export function filterCommands(
  commands: PaletteCommand[],
  query: string,
): PaletteCommand[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return commands
  return commands.filter((c) => {
    const haystack = [c.label, c.group, ...(c.keywords ?? [])]
      .join(" ")
      .toLowerCase()
    return terms.every((t) => haystack.includes(t))
  })
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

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

  const commands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = [
      {
        id: "nav-dashboard",
        label: "Go to Dashboard",
        group: "Navigation",
        icon: Home,
        keywords: ["home"],
        run: () => navigate({ to: "/" }),
      },
      {
        id: "nav-items",
        label: "Go to Items",
        group: "Navigation",
        icon: Briefcase,
        run: () => navigate({ to: "/items" }),
      },
      {
        id: "nav-settings",
        label: "Go to User Settings",
        group: "Navigation",
        icon: Settings,
        keywords: ["profile", "password", "account"],
        run: () => navigate({ to: "/settings" }),
      },
    ]
    if (user?.is_superuser) {
      list.push({
        id: "nav-admin",
        label: "Go to Admin",
        group: "Navigation",
        icon: Users,
        keywords: ["users"],
        run: () => navigate({ to: "/admin" }),
      })
    }
    list.push(
      {
        id: "theme-light",
        label: "Light theme",
        group: "Appearance",
        icon: Sun,
        run: () => setTheme("light"),
      },
      {
        id: "theme-dark",
        label: "Dark theme",
        group: "Appearance",
        icon: Moon,
        run: () => setTheme("dark"),
      },
      {
        id: "theme-system",
        label: "System theme",
        group: "Appearance",
        icon: Monitor,
        run: () => setTheme("system"),
      },
      {
        id: "logout",
        label: "Log out",
        group: "Account",
        icon: LogOut,
        keywords: ["sign out"],
        run: () => logout(),
      },
    )
    return list
  }, [navigate, user?.is_superuser, setTheme, logout])

  const results = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  )

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setActive(0)
    }
  }

  const execute = (command: PaletteCommand | undefined) => {
    if (!command) return
    handleOpenChange(false)
    command.run()
  }

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      if (results.length) setActive((a) => (a + 1) % results.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      if (results.length)
        setActive((a) => (a - 1 + results.length) % results.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(results[active])
    }
  }

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView?.({ block: "nearest" })
  }, [active, results])

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Type a command or search..."
            aria-label="Search commands"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div
          id="command-palette-list"
          ref={listRef}
          role="listbox"
          className="max-h-80 overflow-y-auto p-1"
        >
          {results.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </p>
          )}
          {results.map((c, i) => {
            const Icon = c.icon
            const showGroup = i === 0 || results[i - 1].group !== c.group
            return (
              <div key={c.id}>
                {showGroup && (
                  <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                    {c.group}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  tabIndex={-1}
                  onMouseMove={() => setActive(i)}
                  onClick={() => execute(c)}
                  onKeyDown={(e) => e.key === "Enter" && execute(c)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                    i === active && "bg-accent text-accent-foreground",
                  )}
                >
                  <Icon className="size-4 text-muted-foreground" />
                  {c.label}
                </div>
              </div>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
