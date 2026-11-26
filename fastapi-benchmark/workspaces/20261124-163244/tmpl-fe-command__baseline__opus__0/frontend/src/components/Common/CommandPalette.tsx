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
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"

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

type LucideIcon = React.FC<React.SVGProps<SVGSVGElement>>

export interface Command {
  id: string
  title: string
  group: string
  icon: LucideIcon
  keywords?: string[]
  shortcut?: string
  run: () => void
}

/**
 * Returns true when every whitespace-separated token of the query appears in
 * the command's title, group or keywords (case-insensitive).
 */
export function matchesCommand(command: Command, query: string): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const haystack = [command.title, command.group, ...(command.keywords ?? [])]
    .join(" ")
    .toLowerCase()
  return tokens.every((token) => haystack.includes(token))
}

function useCommands(close: () => void): Command[] {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  return useMemo(() => {
    const go = (to: string) => () => {
      close()
      navigate({ to })
    }
    const theme = (value: "light" | "dark" | "system") => () => {
      close()
      setTheme(value)
    }

    const commands: Command[] = [
      {
        id: "nav-dashboard",
        title: "Go to Dashboard",
        group: "Navigation",
        icon: Home,
        keywords: ["home"],
        run: go("/"),
      },
      {
        id: "nav-items",
        title: "Go to Items",
        group: "Navigation",
        icon: Briefcase,
        keywords: ["list"],
        run: go("/items"),
      },
    ]

    if (user?.is_superuser) {
      commands.push({
        id: "nav-admin",
        title: "Go to Admin",
        group: "Navigation",
        icon: Users,
        keywords: ["users", "manage"],
        run: go("/admin"),
      })
    }

    commands.push(
      {
        id: "nav-settings",
        title: "Go to Settings",
        group: "Navigation",
        icon: Settings,
        keywords: ["profile", "account", "password", "preferences"],
        run: go("/settings"),
      },
      {
        id: "theme-light",
        title: "Switch to Light Theme",
        group: "Appearance",
        icon: Sun,
        keywords: ["mode", "appearance"],
        run: theme("light"),
      },
      {
        id: "theme-dark",
        title: "Switch to Dark Theme",
        group: "Appearance",
        icon: Moon,
        keywords: ["mode", "appearance"],
        run: theme("dark"),
      },
      {
        id: "theme-system",
        title: "Use System Theme",
        group: "Appearance",
        icon: Monitor,
        keywords: ["mode", "appearance", "auto"],
        run: theme("system"),
      },
      {
        id: "account-logout",
        title: "Log out",
        group: "Account",
        icon: LogOut,
        keywords: ["sign out", "logout", "exit"],
        run: () => {
          close()
          logout()
        },
      },
    )

    return commands
  }, [close, navigate, setTheme, user?.is_superuser, logout])
}

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()

  const close = useCallback(() => setOpen(false), [])
  const commands = useCommands(close)

  const filtered = useMemo(
    () => commands.filter((c) => matchesCommand(c, query)),
    [commands, query],
  )

  const groups = useMemo(() => {
    const map = new Map<string, { command: Command; index: number }[]>()
    filtered.forEach((command, index) => {
      const list = map.get(command.group) ?? []
      list.push({ command, index })
      map.set(command.group, list)
    })
    return Array.from(map.entries())
  }, [filtered])

  // Global Cmd/Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "k" &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  // Reset state whenever the palette is opened
  useEffect(() => {
    if (open) {
      setQuery("")
      setActiveIndex(0)
    }
  }, [open])

  // Keep the active item in view
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    )
    el?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const count = filtered.length
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        if (count) setActiveIndex((i) => (i + 1) % count)
        break
      case "ArrowUp":
        event.preventDefault()
        if (count) setActiveIndex((i) => (i - 1 + count) % count)
        break
      case "Home":
        event.preventDefault()
        setActiveIndex(0)
        break
      case "End":
        event.preventDefault()
        if (count) setActiveIndex(count - 1)
        break
      case "Enter":
        event.preventDefault()
        filtered[activeIndex]?.run()
        break
    }
  }

  const activeId =
    filtered[activeIndex] !== undefined
      ? `${listboxId}-${filtered[activeIndex].id}`
      : undefined

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-muted-foreground w-full max-w-64 justify-start gap-2 font-normal"
        data-testid="command-palette-trigger"
        aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search commands...</span>
        <kbd className="bg-muted pointer-events-none hidden h-5 items-center gap-1 rounded border px-1.5 font-mono text-[10px] font-medium select-none sm:inline-flex">
          {isMac ? "⌘" : "Ctrl"} K
        </kbd>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
          data-testid="command-palette"
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Search for a command to run
          </DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="text-muted-foreground size-4 shrink-0" />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActiveIndex(0)
              }}
              onKeyDown={onInputKeyDown}
              placeholder="Type a command or search..."
              className="placeholder:text-muted-foreground flex h-12 w-full bg-transparent text-sm outline-none"
              role="combobox"
              aria-expanded="true"
              aria-controls={listboxId}
              aria-activedescendant={activeId}
              aria-autocomplete="list"
              aria-label="Search commands"
            />
          </div>
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Commands"
            className="max-h-80 overflow-y-auto p-2"
          >
            {filtered.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                No results found.
              </p>
            ) : (
              groups.map(([group, entries]) => (
                <div key={group} role="group" aria-label={group}>
                  <div className="text-muted-foreground px-2 py-1.5 text-xs font-medium">
                    {group}
                  </div>
                  {entries.map(({ command, index }) => {
                    const Icon = command.icon
                    const active = index === activeIndex
                    return (
                      <div
                        key={command.id}
                        id={`${listboxId}-${command.id}`}
                        role="option"
                        aria-selected={active}
                        tabIndex={-1}
                        data-index={index}
                        onMouseMove={() => {
                          if (!active) setActiveIndex(index)
                        }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => command.run()}
                        onKeyDown={() => {}}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm select-none",
                          active && "bg-accent text-accent-foreground",
                        )}
                      >
                        <Icon className="text-muted-foreground size-4" />
                        <span className="flex-1">{command.title}</span>
                        {command.shortcut && (
                          <kbd className="text-muted-foreground font-mono text-xs">
                            {command.shortcut}
                          </kbd>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

export default CommandPalette
