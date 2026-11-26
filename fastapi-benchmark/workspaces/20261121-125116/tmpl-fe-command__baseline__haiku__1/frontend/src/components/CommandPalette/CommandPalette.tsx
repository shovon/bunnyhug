import { useNavigate } from "@tanstack/react-router"
import { Search } from "lucide-react"
import * as React from "react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"
import { type Command, buildCommands, filterCommands } from "./commands"

const LIST_ID = "command-palette-list"
const IS_MAC =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent)

interface CommandPaletteContextValue {
  open: boolean
  setOpen: (open: boolean) => void
}

const CommandPaletteContext =
  React.createContext<CommandPaletteContextValue | null>(null)

export function CommandPaletteProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  const value = React.useMemo(() => ({ open, setOpen }), [open])

  return (
    <CommandPaletteContext.Provider value={value}>
      {children}
    </CommandPaletteContext.Provider>
  )
}

export function useCommandPalette() {
  const context = React.useContext(CommandPaletteContext)
  if (!context) {
    throw new Error(
      "useCommandPalette must be used within a CommandPaletteProvider",
    )
  }
  return context
}

/** Header button that opens the palette; useful for mouse and touch users. */
export function CommandPaletteTrigger() {
  const { setOpen } = useCommandPalette()

  return (
    <Button
      variant="outline"
      size="sm"
      className="ml-auto gap-2 text-muted-foreground"
      aria-label="Open command palette"
      onClick={() => setOpen(true)}
      data-testid="command-palette-trigger"
    >
      <Search className="size-4" />
      <span className="hidden sm:inline">Search</span>
      <kbd className="pointer-events-none hidden h-5 items-center rounded border bg-muted px-1.5 font-mono text-[10px] font-medium sm:inline-flex">
        {IS_MAC ? "⌘K" : "Ctrl K"}
      </kbd>
    </Button>
  )
}

export function CommandPalette() {
  const { open, setOpen } = useCommandPalette()
  const [query, setQuery] = React.useState("")
  const [activeIndex, setActiveIndex] = React.useState(0)
  const listRef = React.useRef<HTMLDivElement>(null)

  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { logout, user } = useAuth()

  const commands = buildCommands({
    navigate,
    setTheme,
    logout,
    isSuperuser: Boolean(user?.is_superuser),
  })
  const results = filterCommands(commands, query)

  // Global Cmd/Ctrl+K toggles the palette from anywhere in the layout.
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "k" &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault()
        setOpen(!open)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [open, setOpen])

  // Keep the highlighted option visible when navigating with the keyboard.
  React.useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setActiveIndex(0)
    }
  }

  const handleQueryChange = (value: string) => {
    setQuery(value)
    setActiveIndex(0)
  }

  const runCommand = (command: Command) => {
    handleOpenChange(false)
    command.perform()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Ignore Enter/arrows while an IME composition is in progress.
    if (event.nativeEvent.isComposing) return

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        if (results.length > 0) {
          setActiveIndex((index) => (index + 1) % results.length)
        }
        break
      case "ArrowUp":
        event.preventDefault()
        if (results.length > 0) {
          setActiveIndex(
            (index) => (index - 1 + results.length) % results.length,
          )
        }
        break
      case "Enter": {
        const command = results[activeIndex]
        if (command) {
          event.preventDefault()
          runCommand(command)
        }
        break
      }
    }
  }

  const activeCommand = results[activeIndex]

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
        data-testid="command-palette"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Command palette</DialogTitle>
          <DialogDescription>
            Search for a page or action and run it.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="text"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={LIST_ID}
            aria-autocomplete="list"
            aria-activedescendant={
              activeCommand ? `command-option-${activeCommand.id}` : undefined
            }
            autoComplete="off"
            autoFocus
            placeholder="Type a command or search..."
            value={query}
            onChange={(event) => handleQueryChange(event.target.value)}
            onKeyDown={handleKeyDown}
            data-testid="command-palette-input"
            className="flex h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div
          ref={listRef}
          id={LIST_ID}
          role="listbox"
          aria-label="Commands"
          className="max-h-80 overflow-y-auto p-1"
        >
          {results.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </p>
          ) : (
            results.map((command, index) => {
              const showGroup =
                index === 0 || results[index - 1].group !== command.group
              const isActive = index === activeIndex
              const Icon = command.icon

              return (
                <React.Fragment key={command.id}>
                  {showGroup && (
                    <div
                      role="presentation"
                      className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
                    >
                      {command.group}
                    </div>
                  )}
                  <div
                    id={`command-option-${command.id}`}
                    role="option"
                    aria-selected={isActive}
                    data-index={index}
                    data-testid="command-palette-item"
                    onClick={() => runCommand(command)}
                    onPointerMove={() => setActiveIndex(index)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                      isActive && "bg-accent text-accent-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{command.title}</span>
                  </div>
                </React.Fragment>
              )
            })
          )}
        </div>

        <div className="flex items-center gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
          <span>↑↓ navigate</span>
          <span>↵ select</span>
          <span>esc close</span>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
