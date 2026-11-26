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
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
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
import { type PaletteCommand, filterCommands } from "./filterCommands"

const LIST_ID = "command-palette-list"

interface CommandPaletteContextValue {
  openPalette: () => void
}

const CommandPaletteContext = createContext<CommandPaletteContextValue | null>(
  null,
)

export function useCommandPalette() {
  const context = useContext(CommandPaletteContext)

  if (!context)
    throw new Error("useCommandPalette must be used within CommandPaletteProvider")

  return context
}

/**
 * Owns the palette's open state, binds Cmd/Ctrl+K to toggle it, and renders
 * the dialog. Must be rendered inside the router and query providers.
 */
export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)

  const openPalette = useCallback(() => setIsOpen(true), [])

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      const isShortcut =
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k"

      if (!isShortcut) return

      event.preventDefault()
      setIsOpen((previous) => !previous)
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  return (
    <CommandPaletteContext.Provider value={{ openPalette }}>
      {children}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Search for a page or action and press Enter to run it.
          </DialogDescription>
          <CommandPalettePanel onRun={() => setIsOpen(false)} />
        </DialogContent>
      </Dialog>
    </CommandPaletteContext.Provider>
  )
}

/** Header button that opens the palette. Shows the shortcut as a hint. */
export function CommandPaletteTrigger() {
  const { openPalette } = useCommandPalette()
  const isMac =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent)

  return (
    <Button
      variant="outline"
      size="sm"
      className="ml-auto text-muted-foreground"
      onClick={openPalette}
      data-testid="command-palette-trigger"
    >
      <Search className="size-4" />
      <span className="hidden sm:inline">Search</span>
      <kbd className="hidden rounded border px-1.5 font-mono text-xs sm:inline">
        {isMac ? "⌘K" : "Ctrl K"}
      </kbd>
    </Button>
  )
}

function CommandPalettePanel({ onRun }: { onRun: () => void }) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])

  const commands: PaletteCommand[] = [
    {
      id: "nav-dashboard",
      title: "Go to Dashboard",
      group: "Navigation",
      keywords: ["home"],
      icon: Home,
      run: () => navigate({ to: "/" }),
    },
    {
      id: "nav-items",
      title: "Go to Items",
      group: "Navigation",
      keywords: ["list", "records"],
      icon: Briefcase,
      run: () => navigate({ to: "/items" }),
    },
    ...(user?.is_superuser
      ? [
          {
            id: "nav-admin",
            title: "Go to Admin",
            group: "Navigation",
            keywords: ["users", "manage"],
            icon: Users,
            run: () => navigate({ to: "/admin" }),
          },
        ]
      : []),
    {
      id: "nav-settings",
      title: "Go to User Settings",
      group: "Navigation",
      keywords: ["profile", "account", "password"],
      icon: Settings,
      run: () => navigate({ to: "/settings" }),
    },
    {
      id: "theme-light",
      title: "Use Light theme",
      group: "Appearance",
      keywords: ["theme", "color", "mode"],
      icon: Sun,
      run: () => setTheme("light"),
    },
    {
      id: "theme-dark",
      title: "Use Dark theme",
      group: "Appearance",
      keywords: ["theme", "color", "mode"],
      icon: Moon,
      run: () => setTheme("dark"),
    },
    {
      id: "theme-system",
      title: "Use System theme",
      group: "Appearance",
      keywords: ["theme", "color", "mode", "auto"],
      icon: Monitor,
      run: () => setTheme("system"),
    },
    {
      id: "account-logout",
      title: "Log Out",
      group: "Account",
      keywords: ["sign out", "logout"],
      icon: LogOut,
      run: () => logout(),
    },
  ]

  const results = filterCommands(commands, query)
  const activeCommand = results[activeIndex]

  useEffect(() => {
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  const runCommand = (command: PaletteCommand) => {
    onRun()
    command.run()
  }

  const handleQueryChange = (value: string) => {
    setQuery(value)
    setActiveIndex(0)
  }

  const moveActive = (delta: number) => {
    if (results.length === 0) return
    setActiveIndex((index) => (index + delta + results.length) % results.length)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        moveActive(1)
        break
      case "ArrowUp":
        event.preventDefault()
        moveActive(-1)
        break
      case "Enter":
        event.preventDefault()
        if (activeCommand) runCommand(activeCommand)
        break
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Search commands"
          aria-expanded="true"
          aria-controls={LIST_ID}
          aria-autocomplete="list"
          aria-activedescendant={
            activeCommand ? `command-palette-option-${activeCommand.id}` : undefined
          }
          placeholder="Type a command or search…"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
          onKeyDown={handleKeyDown}
          data-testid="command-palette-input"
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>

      <div id={LIST_ID} role="listbox" className="max-h-80 overflow-y-auto p-2">
        {results.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No results found.
          </p>
        ) : (
          results.map((command, index) => {
            const Icon = command.icon
            const isActive = index === activeIndex

            return (
              <button
                key={command.id}
                ref={(element) => {
                  optionRefs.current[index] = element
                }}
                id={`command-palette-option-${command.id}`}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => runCommand(command)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm",
                  isActive && "bg-accent text-accent-foreground",
                )}
              >
                {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
                <span className="flex-1 truncate">{command.title}</span>
                <span className="text-xs text-muted-foreground">
                  {command.group}
                </span>
              </button>
            )
          })
        )}
      </div>

      <div className="flex items-center gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
        <span>↑↓ to navigate</span>
        <span>↵ to select</span>
        <span>esc to close</span>
      </div>
    </>
  )
}
