import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  type LucideIcon,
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
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

export type PaletteCommand = {
  id: string
  title: string
  group: string
  icon: LucideIcon
  keywords?: string[]
  run: () => void
}

/** Case-insensitive match: every query word must appear in the title/keywords. */
export function filterCommands(
  commands: PaletteCommand[],
  query: string,
): PaletteCommand[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return commands
  return commands.filter((c) => {
    const haystack = [c.title, c.group, ...(c.keywords ?? [])]
      .join(" ")
      .toLowerCase()
    return words.every((w) => haystack.includes(w))
  })
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  const commands = useMemo<PaletteCommand[]>(() => {
    const go = (to: string) => () => navigate({ to })
    const list: PaletteCommand[] = [
      { id: "dashboard", title: "Dashboard", group: "Navigation", icon: Home, keywords: ["home"], run: go("/") },
      { id: "items", title: "Items", group: "Navigation", icon: Briefcase, run: go("/items") },
      { id: "settings", title: "User Settings", group: "Navigation", icon: Settings, keywords: ["profile", "password", "account"], run: go("/settings") },
    ]
    if (user?.is_superuser) {
      list.push({ id: "admin", title: "Admin", group: "Navigation", icon: Users, keywords: ["users"], run: go("/admin") })
    }
    list.push(
      { id: "theme-light", title: "Light theme", group: "Appearance", icon: Sun, keywords: ["mode"], run: () => setTheme("light") },
      { id: "theme-dark", title: "Dark theme", group: "Appearance", icon: Moon, keywords: ["mode"], run: () => setTheme("dark") },
      { id: "theme-system", title: "System theme", group: "Appearance", icon: Monitor, keywords: ["mode"], run: () => setTheme("system") },
      { id: "logout", title: "Log out", group: "Account", icon: LogOut, keywords: ["sign out"], run: logout },
    )
    return list
  }, [navigate, setTheme, user?.is_superuser, logout])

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

  const select = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return
    handleOpenChange(false)
    cmd.run()
  }

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((i) => (results.length ? (i + 1) % results.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) =>
        results.length ? (i - 1 + results.length) % results.length : 0,
      )
    } else if (e.key === "Enter") {
      e.preventDefault()
      select(results[active])
    }
  }

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest" })
  }, [active, results])

  let lastGroup = ""

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-0 overflow-hidden p-0 sm:max-w-lg"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="command-palette-list"
            aria-label="Search commands"
            placeholder="Type a command or search..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onInputKeyDown}
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div
          ref={listRef}
          id="command-palette-list"
          role="listbox"
          className="max-h-80 overflow-y-auto p-1"
        >
          {results.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </p>
          )}
          {results.map((cmd, i) => {
            const showGroup = cmd.group !== lastGroup
            lastGroup = cmd.group
            return (
              <div key={cmd.id}>
                {showGroup && (
                  <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                    {cmd.group}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  onMouseMove={() => setActive(i)}
                  onClick={() => select(cmd)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") select(cmd)
                  }}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                    i === active && "bg-accent text-accent-foreground",
                  )}
                >
                  <cmd.icon className="size-4 text-muted-foreground" />
                  {cmd.title}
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
