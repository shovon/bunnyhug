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
import { useEffect, useMemo, useRef, useState } from "react"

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
  group: string
  icon: React.ComponentType<{ className?: string }>
  keywords?: string
  run: () => void
}

export function matchesQuery(command: Command, query: string) {
  const haystack =
    `${command.title} ${command.group} ${command.keywords ?? ""}`.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(term))
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => navigate({ to })
    const list: Command[] = [
      { id: "nav-dashboard", title: "Dashboard", group: "Navigation", icon: Home, run: go("/") },
      { id: "nav-items", title: "Items", group: "Navigation", icon: Briefcase, run: go("/items") },
      {
        id: "nav-settings",
        title: "User Settings",
        group: "Navigation",
        icon: Settings,
        keywords: "profile password account",
        run: go("/settings"),
      },
    ]
    if (user?.is_superuser) {
      list.push({
        id: "nav-admin",
        title: "Admin",
        group: "Navigation",
        icon: Users,
        keywords: "users manage",
        run: go("/admin"),
      })
    }
    list.push(
      { id: "theme-light", title: "Light theme", group: "Appearance", icon: Sun, keywords: "mode", run: () => setTheme("light") },
      { id: "theme-dark", title: "Dark theme", group: "Appearance", icon: Moon, keywords: "mode", run: () => setTheme("dark") },
      { id: "theme-system", title: "System theme", group: "Appearance", icon: Monitor, keywords: "mode auto", run: () => setTheme("system") },
      { id: "logout", title: "Log out", group: "Account", icon: LogOut, keywords: "sign out", run: logout },
    )
    return list
  }, [navigate, setTheme, user?.is_superuser, logout])

  const filtered = useMemo(
    () => commands.filter((c) => matchesQuery(c, query)),
    [commands, query],
  )

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setActiveIndex(0)
    }
  }

  const execute = (command: Command | undefined) => {
    if (!command) return
    handleOpenChange(false)
    command.run()
  }

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      if (filtered.length) setActiveIndex((i) => (i + 1) % filtered.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      if (filtered.length)
        setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(filtered[activeIndex])
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-label="Search commands"
            placeholder="Type a command or search..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={onInputKeyDown}
            className="h-12 w-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
          />
        </div>
        <div
          id="command-palette-list"
          role="listbox"
          ref={listRef}
          className="max-h-80 overflow-y-auto p-1"
        >
          {filtered.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </p>
          )}
          {filtered.map((command, index) => {
            const showGroup =
              index === 0 || filtered[index - 1].group !== command.group
            const active = index === activeIndex
            return (
              <div key={command.id}>
                {showGroup && (
                  <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                    {command.group}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={active}
                  data-active={active}
                  onMouseMove={() => setActiveIndex(index)}
                  onClick={() => execute(command)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                    active && "bg-accent text-accent-foreground",
                  )}
                >
                  <command.icon className="size-4 text-muted-foreground" />
                  {command.title}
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
