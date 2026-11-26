import * as DialogPrimitive from "@radix-ui/react-dialog"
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
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import useAuth from "@/hooks/useAuth"
import { filterCommands } from "@/lib/command-filter"
import { cn } from "@/lib/utils"

export interface Command {
  id: string
  title: string
  group: string
  icon: LucideIcon
  keywords?: string[]
  perform: () => void
}

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)

function useCommands(): Command[] {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  return useMemo(() => {
    const commands: Command[] = [
      {
        id: "nav-dashboard",
        title: "Go to Dashboard",
        group: "Navigation",
        icon: Home,
        keywords: ["home", "index"],
        perform: () => navigate({ to: "/" }),
      },
      {
        id: "nav-items",
        title: "Go to Items",
        group: "Navigation",
        icon: Briefcase,
        keywords: ["list", "manage"],
        perform: () => navigate({ to: "/items" }),
      },
    ]

    if (user?.is_superuser) {
      commands.push({
        id: "nav-admin",
        title: "Go to Admin",
        group: "Navigation",
        icon: Users,
        keywords: ["users", "manage", "superuser"],
        perform: () => navigate({ to: "/admin" }),
      })
    }

    commands.push(
      {
        id: "nav-settings",
        title: "Go to Settings",
        group: "Navigation",
        icon: Settings,
        keywords: [
          "preferences",
          "account",
          "profile",
          "password",
          "email",
          "name",
        ],
        perform: () => navigate({ to: "/settings" }),
      },
      {
        id: "account-logout",
        title: "Log out",
        group: "Account",
        icon: LogOut,
        keywords: ["sign out", "logout", "exit"],
        perform: () => logout(),
      },
      {
        id: "theme-light",
        title: "Switch to light theme",
        group: "Theme",
        icon: Sun,
        keywords: ["appearance", "mode", "bright"],
        perform: () => setTheme("light"),
      },
      {
        id: "theme-dark",
        title: "Switch to dark theme",
        group: "Theme",
        icon: Moon,
        keywords: ["appearance", "mode", "night"],
        perform: () => setTheme("dark"),
      },
      {
        id: "theme-system",
        title: "Use system theme",
        group: "Theme",
        icon: Monitor,
        keywords: ["appearance", "mode", "auto", "os"],
        perform: () => setTheme("system"),
      },
    )

    return commands
  }, [navigate, setTheme, user?.is_superuser, logout])
}

/** Group commands, preserving first-appearance order of both groups and items. */
function groupCommands(commands: Command[]) {
  const groups = new Map<string, Command[]>()
  for (const command of commands) {
    const list = groups.get(command.group)
    if (list) list.push(command)
    else groups.set(command.group, [command])
  }
  return Array.from(groups, ([name, items]) => ({ name, items }))
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const commands = useCommands()

  const groups = useMemo(
    () => groupCommands(filterCommands(commands, query)),
    [commands, query],
  )
  // Flattened in visual order so keyboard navigation matches what is shown.
  const visible = useMemo(() => groups.flatMap((g) => g.items), [groups])
  const active = visible[activeIndex]
  const optionId = (command: Command) => `${listId}-${command.id}`

  // Global shortcut: Cmd+K / Ctrl+K toggles the palette.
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

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setActiveIndex(0)
    }
  }, [])

  // Keep the highlighted option in view.
  useEffect(() => {
    if (!active || !listRef.current) return
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-command-id="${active.id}"]`,
    )
    el?.scrollIntoView({ block: "nearest" })
  }, [active])

  const run = (command: Command) => {
    handleOpenChange(false)
    command.perform()
  }

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const count = visible.length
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
        if (active) run(active)
        break
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground w-full max-w-64 justify-start gap-2 font-normal"
        onClick={() => setOpen(true)}
        data-testid="command-palette-trigger"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search commands...</span>
        <kbd className="bg-muted pointer-events-none hidden h-5 items-center gap-0.5 rounded border px-1.5 font-mono text-[10px] font-medium select-none sm:inline-flex">
          {isMac ? "⌘" : "Ctrl"}
          <span>K</span>
        </kbd>
      </Button>

      <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50" />
          <DialogPrimitive.Content
            data-testid="command-palette"
            className="bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[20%] left-[50%] z-50 w-full max-w-[calc(100%-2rem)] translate-x-[-50%] overflow-hidden rounded-lg border shadow-lg duration-200 sm:max-w-lg"
          >
            <DialogPrimitive.Title className="sr-only">
              Command palette
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              Search for a command to run. Use the arrow keys to navigate and
              Enter to select.
            </DialogPrimitive.Description>

            <div className="flex items-center gap-2 border-b px-3">
              <Search className="text-muted-foreground size-4 shrink-0" />
              <input
                // biome-ignore lint/a11y/noAutofocus: palette input should be focused on open
                autoFocus
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={active ? optionId(active) : undefined}
                placeholder="Type a command or search..."
                className="placeholder:text-muted-foreground h-12 w-full bg-transparent text-sm outline-hidden"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  // Highlight the top result whenever the query changes.
                  setActiveIndex(0)
                }}
                onKeyDown={onInputKeyDown}
              />
            </div>

            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="Commands"
              className="max-h-80 overflow-y-auto p-1"
            >
              {visible.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  No results found.
                </p>
              ) : (
                groups.map((group) => (
                  <div key={group.name} role="group" aria-label={group.name}>
                    <div className="text-muted-foreground px-2 py-1.5 text-xs font-medium">
                      {group.name}
                    </div>
                    {group.items.map((command) => {
                      const isActive = command.id === active?.id
                      const Icon = command.icon
                      return (
                        // Focus stays on the input; options are driven via
                        // aria-activedescendant, so no key handler here.
                        // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by combobox input
                        <div
                          key={command.id}
                          id={optionId(command)}
                          role="option"
                          tabIndex={-1}
                          aria-selected={isActive}
                          data-command-id={command.id}
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm select-none",
                            isActive && "bg-accent text-accent-foreground",
                          )}
                          onMouseMove={() => {
                            const idx = visible.indexOf(command)
                            if (idx !== activeIndex) setActiveIndex(idx)
                          }}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => run(command)}
                        >
                          <Icon className="text-muted-foreground size-4" />
                          <span>{command.title}</span>
                        </div>
                      )
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="text-muted-foreground flex items-center gap-3 border-t px-3 py-2 text-xs">
              <span>
                <kbd className="font-mono">↑↓</kbd> navigate
              </span>
              <span>
                <kbd className="font-mono">↵</kbd> select
              </span>
              <span>
                <kbd className="font-mono">esc</kbd> close
              </span>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )
}

export default CommandPalette
