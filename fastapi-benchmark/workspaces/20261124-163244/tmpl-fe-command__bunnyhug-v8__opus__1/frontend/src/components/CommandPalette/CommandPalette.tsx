import { useNavigate } from "@tanstack/react-router"
import { LogOut, Monitor, Moon, Search, Settings, Sun } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { navItems } from "@/components/Sidebar/AppSidebar"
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
import { type Command, filterCommands, moveIndex } from "./commands"

function useCommands(): Command[] {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  return useMemo(
    () => [
      ...navItems(user).map((item) => ({
        id: `nav:${item.path}`,
        group: "Navigation",
        title: `Go to ${item.title}`,
        keywords: ["page", "navigate", item.path],
        icon: item.icon,
        run: () => navigate({ to: item.path }),
      })),
      {
        id: "nav:/settings",
        group: "Navigation",
        title: "Go to Settings",
        keywords: ["page", "profile", "account", "password"],
        icon: Settings,
        run: () => navigate({ to: "/settings" }),
      },
      {
        id: "theme:light",
        group: "Appearance",
        title: "Light theme",
        keywords: ["theme", "appearance", "mode"],
        icon: Sun,
        run: () => setTheme("light"),
      },
      {
        id: "theme:dark",
        group: "Appearance",
        title: "Dark theme",
        keywords: ["theme", "appearance", "mode"],
        icon: Moon,
        run: () => setTheme("dark"),
      },
      {
        id: "theme:system",
        group: "Appearance",
        title: "System theme",
        keywords: ["theme", "appearance", "mode"],
        icon: Monitor,
        run: () => setTheme("system"),
      },
      {
        id: "account:logout",
        group: "Account",
        title: "Log out",
        keywords: ["sign out", "exit"],
        icon: LogOut,
        run: logout,
      },
    ],
    [user, navigate, setTheme, logout],
  )
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const commands = useCommands()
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

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [active])

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setActive(0)
    }
  }

  const execute = (command: Command | undefined) => {
    if (!command) return
    onOpenChange(false)
    command.run()
  }

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) =>
        moveIndex(i, e.key === "ArrowDown" ? 1 : -1, results.length),
      )
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(results[active])
    }
  }

  const optionId = (c: Command) => `command-${c.id}`

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto gap-2 text-muted-foreground"
        onClick={() => setOpen(true)}
        data-testid="command-palette-trigger"
      >
        <Search className="size-4" />
        <span className="hidden sm:inline">Search commands…</span>
        <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">
          ⌘K
        </kbd>
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0">
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Search for a command to run
          </DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls="command-palette-list"
              aria-activedescendant={
                results[active] ? optionId(results[active]) : undefined
              }
              placeholder="Type a command or search…"
              className="h-12 w-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onInputKeyDown}
            />
          </div>
          <div
            ref={listRef}
            id="command-palette-list"
            role="listbox"
            className="max-h-80 overflow-y-auto p-1"
          >
            {results.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No results found.
              </p>
            ) : (
              results.map((command, i) => (
                <div
                  key={command.id}
                  id={optionId(command)}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === active}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                    i === active && "bg-accent text-accent-foreground",
                  )}
                  onMouseMove={() => setActive(i)}
                  onClick={() => execute(command)}
                  onKeyDown={(e) => e.key === "Enter" && execute(command)}
                >
                  <command.icon className="size-4 text-muted-foreground" />
                  <span>{command.title}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {command.group}
                  </span>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
