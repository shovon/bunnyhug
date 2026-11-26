import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  type LucideIcon,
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

type Command = {
  id: string
  label: string
  group: "Navigation" | "Theme" | "Account"
  icon: LucideIcon
  keywords?: string
  run: () => void
}

export function filterCommands(commands: Command[], query: string): Command[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return commands
  return commands.filter((c) => {
    const haystack = `${c.label} ${c.group} ${c.keywords ?? ""}`.toLowerCase()
    return terms.every((t) => haystack.includes(t))
  })
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      {
        id: "nav-dashboard",
        label: "Go to Dashboard",
        group: "Navigation",
        icon: Home,
        keywords: "home",
        run: () => navigate({ to: "/" }),
      },
      {
        id: "nav-items",
        label: "Go to Items",
        group: "Navigation",
        icon: Briefcase,
        run: () => navigate({ to: "/items" }),
      },
    ]
    if (user?.is_superuser) {
      list.push({
        id: "nav-admin",
        label: "Go to Admin",
        group: "Navigation",
        icon: Users,
        keywords: "users",
        run: () => navigate({ to: "/admin" }),
      })
    }
    list.push(
      {
        id: "nav-settings",
        label: "Go to User Settings",
        group: "Navigation",
        icon: Settings,
        keywords: "profile password account",
        run: () => navigate({ to: "/settings" }),
      },
      {
        id: "theme-light",
        label: "Light theme",
        group: "Theme",
        icon: Sun,
        keywords: "appearance",
        run: () => setTheme("light"),
      },
      {
        id: "theme-dark",
        label: "Dark theme",
        group: "Theme",
        icon: Moon,
        keywords: "appearance",
        run: () => setTheme("dark"),
      },
      {
        id: "theme-system",
        label: "System theme",
        group: "Theme",
        icon: Monitor,
        keywords: "appearance",
        run: () => setTheme("system"),
      },
      {
        id: "logout",
        label: "Log out",
        group: "Account",
        icon: LogOut,
        keywords: "sign out",
        run: () => logout(),
      },
    )
    return list
  }, [navigate, setTheme, logout, user?.is_superuser])

  const results = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  )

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

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setActive(0)
    }
  }

  const execute = (command: Command | undefined) => {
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when selection changes
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest" })
  }, [active])

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            // biome-ignore lint/a11y/noAutofocus: palette input should be focused on open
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
            className="h-12 w-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
          />
        </div>
        <ul
          id="command-palette-list"
          ref={listRef}
          role="listbox"
          className="max-h-80 overflow-y-auto p-1"
        >
          {results.length === 0 && (
            <li className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </li>
          )}
          {results.map((command, index) => {
            const showGroup =
              index === 0 || results[index - 1].group !== command.group
            return (
              <li key={command.id} role="presentation">
                {showGroup && (
                  <div className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                    {command.group}
                  </div>
                )}
                <div
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === active}
                  onMouseMove={() => setActive(index)}
                  onClick={() => execute(command)}
                  onKeyDown={() => {}}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                    index === active && "bg-accent text-accent-foreground",
                  )}
                >
                  <command.icon className="size-4 text-muted-foreground" />
                  {command.label}
                </div>
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
