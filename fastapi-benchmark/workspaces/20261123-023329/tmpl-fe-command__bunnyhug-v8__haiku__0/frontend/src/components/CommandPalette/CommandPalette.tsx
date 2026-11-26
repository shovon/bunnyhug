import { useRouter } from "@tanstack/react-router"
import { type KeyboardEvent, useEffect, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"
import { buildCommands } from "./commands"
import { type Command, filterCommands } from "./search"

// Mounted once in the authenticated layout. Ctrl/Cmd+K toggles it.
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  const router = useRouter()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const commands = buildCommands({
    navigate: (path) => router.history.push(path),
    logout,
    setTheme,
    isSuperuser: user?.is_superuser,
  })
  const results = filterCommands(commands, query)
  const selected = Math.min(active, Math.max(results.length - 1, 0))

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setActive(0)
  }

  const runCommand = (command: Command) => {
    handleOpenChange(false)
    command.run()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = results.length
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActive(count ? (selected + 1) % count : 0)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActive(count ? (selected - 1 + count) % count : 0)
    } else if (event.key === "Enter") {
      const command = results[selected]
      if (command) {
        event.preventDefault()
        runCommand(command)
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a page or action and press Enter to run it.
        </DialogDescription>
        <Input
          autoFocus
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="command-palette-list"
          aria-activedescendant={
            results[selected] ? `command-${results[selected].id}` : undefined
          }
          placeholder="Type a command or search..."
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={handleKeyDown}
          className="h-12 rounded-none border-x-0 border-t-0 border-b px-4 shadow-none focus-visible:ring-0"
          data-testid="command-palette-input"
        />
        <ul
          id="command-palette-list"
          role="listbox"
          className="max-h-80 overflow-y-auto p-2"
        >
          {results.map((command, index) => {
            const Icon = command.icon
            const isActive = index === selected
            return (
              <li
                key={command.id}
                id={`command-${command.id}`}
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActive(index)}
                onClick={() => runCommand(command)}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm ${
                  isActive ? "bg-accent text-accent-foreground" : ""
                }`}
              >
                {Icon && <Icon className="size-4 text-muted-foreground" />}
                <span className="flex-1 truncate">{command.title}</span>
                <span className="text-xs text-muted-foreground">
                  {command.group}
                </span>
              </li>
            )
          })}
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              No results.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
