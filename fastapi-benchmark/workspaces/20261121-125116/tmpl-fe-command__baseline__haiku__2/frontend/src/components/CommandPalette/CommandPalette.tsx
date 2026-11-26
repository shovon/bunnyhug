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
import { useEffect, useRef, useState } from "react"

import { type Theme, useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import useAuth from "@/hooks/useAuth"
import { type Command, filterCommands } from "./filterCommands"

const THEME_COMMANDS: { theme: Theme; title: string; icon: Command["icon"] }[] =
  [
    { theme: "light", title: "Theme: Light", icon: Sun },
    { theme: "dark", title: "Theme: Dark", icon: Moon },
    { theme: "system", title: "Theme: System", icon: Monitor },
  ]

export function CommandPalette() {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const go = (to: string) => () => navigate({ to })

  const commands: Command[] = [
    {
      id: "nav-dashboard",
      title: "Go to Dashboard",
      group: "Navigation",
      keywords: ["home"],
      icon: Home,
      perform: go("/"),
    },
    {
      id: "nav-items",
      title: "Go to Items",
      group: "Navigation",
      keywords: ["list"],
      icon: Briefcase,
      perform: go("/items"),
    },
    ...(user?.is_superuser
      ? [
          {
            id: "nav-admin",
            title: "Go to Admin",
            group: "Navigation",
            keywords: ["users", "manage"],
            icon: Users,
            perform: go("/admin"),
          },
        ]
      : []),
    {
      id: "nav-settings",
      title: "Go to User Settings",
      group: "Navigation",
      keywords: ["profile", "account"],
      icon: Settings,
      perform: go("/settings"),
    },
    ...THEME_COMMANDS.map(({ theme, title, icon }) => ({
      id: `theme-${theme}`,
      title,
      group: "Appearance",
      keywords: ["appearance", "color", "mode", theme],
      icon,
      perform: () => setTheme(theme),
    })),
    {
      id: "account-logout",
      title: "Log out",
      group: "Account",
      keywords: ["sign out", "logout"],
      icon: LogOut,
      perform: () => logout(),
    },
  ]

  const results = filterCommands(commands, query)
  const activeCommand = results[activeIndex]

  // Ctrl+K / Cmd+K toggles the palette from anywhere in the layout.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen((isOpen) => !isOpen)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  // Start each opening with a clean query and the first result selected.
  useEffect(() => {
    if (!open) {
      setQuery("")
      setActiveIndex(0)
    }
  }, [open])

  // Keep the highlighted option visible while arrowing through a long list.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  const runCommand = (command: Command) => {
    setOpen(false)
    command.perform()
  }

  const moveSelection = (delta: number) => {
    if (results.length === 0) return
    setActiveIndex((index) => (index + delta + results.length) % results.length)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        moveSelection(1)
        break
      case "ArrowUp":
        event.preventDefault()
        moveSelection(-1)
        break
      case "Enter":
        event.preventDefault()
        if (activeCommand) runCommand(activeCommand)
        break
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto text-muted-foreground"
          data-testid="command-palette-trigger"
        >
          <Search />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden rounded border px-1 text-xs sm:inline">
            Ctrl K
          </kbd>
        </Button>
      </DialogTrigger>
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
            type="text"
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-autocomplete="list"
            aria-activedescendant={
              activeCommand ? `command-option-${activeCommand.id}` : undefined
            }
            aria-label="Search commands"
            placeholder="Type a command or search..."
            data-testid="command-palette-input"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleKeyDown}
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div
          ref={listRef}
          id="command-palette-listbox"
          role="listbox"
          aria-label="Commands"
          className="max-h-80 overflow-y-auto p-1"
        >
          {results.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No commands found.
            </p>
          ) : (
            results.map((command, index) => {
              const Icon = command.icon
              const selected = index === activeIndex
              return (
                <button
                  key={command.id}
                  id={`command-option-${command.id}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-testid="command-palette-option"
                  onMouseMove={() => setActiveIndex(index)}
                  onClick={() => runCommand(command)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm outline-none",
                    selected && "bg-accent text-accent-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate">{command.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {command.group}
                  </span>
                </button>
              )
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
