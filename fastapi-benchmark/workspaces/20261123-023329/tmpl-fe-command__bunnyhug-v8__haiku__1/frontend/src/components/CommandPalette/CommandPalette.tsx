import { useNavigate } from "@tanstack/react-router"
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
import { cn } from "@/lib/utils"
import { buildCommands } from "./commands"
import { type Command, filterCommands, moveIndex } from "./rules"

const LISTBOX_ID = "command-palette-listbox"
const optionId = (id: string) => `command-palette-option-${id}`

/**
 * Searchable command menu. Opens with Cmd+K / Ctrl+K. Mount it once inside
 * the authenticated layout so every page gets it.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)

  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { logout, user } = useAuth()

  const commands = buildCommands({
    navigate: (path) => navigate({ to: path }),
    setTheme,
    logout,
    isSuperuser: Boolean(user?.is_superuser),
  })
  const matches = filterCommands(commands, query)
  const activeIndex = Math.min(index, Math.max(matches.length - 1, 0))
  const activeCommand = matches[activeIndex]

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((isOpen) => !isOpen)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setIndex(0)
    }
  }

  const runCommand = (command: Command | undefined) => {
    if (!command) return
    handleOpenChange(false)
    command.run()
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        setIndex(moveIndex(activeIndex, 1, matches.length))
        break
      case "ArrowUp":
        event.preventDefault()
        setIndex(moveIndex(activeIndex, -1, matches.length))
        break
      case "Enter":
        event.preventDefault()
        runCommand(activeCommand)
        break
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it
        </DialogDescription>
        <Input
          autoFocus
          role="combobox"
          aria-expanded={open}
          aria-controls={LISTBOX_ID}
          aria-activedescendant={
            activeCommand ? optionId(activeCommand.id) : undefined
          }
          aria-autocomplete="list"
          placeholder="Type a command or search..."
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setIndex(0)
          }}
          onKeyDown={handleInputKeyDown}
          className="h-12 rounded-none border-0 border-b shadow-none focus-visible:ring-0"
          data-testid="command-palette-input"
        />
        <ul
          id={LISTBOX_ID}
          role="listbox"
          className="max-h-80 overflow-y-auto p-1"
          data-testid="command-palette-list"
        >
          {matches.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              No matching commands
            </li>
          )}
          {matches.map((command, i) => {
            const selected = i === activeIndex
            return (
              <li
                key={command.id}
                id={optionId(command.id)}
                role="option"
                aria-selected={selected}
                onMouseMove={() => setIndex(i)}
                onClick={() => runCommand(command)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-4 rounded-sm px-3 py-2 text-sm",
                  selected && "bg-accent text-accent-foreground",
                )}
              >
                <span>{command.title}</span>
                <span className="text-xs text-muted-foreground">
                  {command.group}
                </span>
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
