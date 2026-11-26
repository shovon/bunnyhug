import { useNavigate } from "@tanstack/react-router"
import type { KeyboardEvent } from "react"
import { useEffect, useRef, useState } from "react"

import { getNavItems } from "@/components/Sidebar/navItems"
import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"
import {
  type Command,
  buildCommands,
  filterCommands,
  isPaletteShortcut,
  nextIndex,
} from "./commands"

const optionId = (index: number) => `command-palette-option-${index}`

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

  const commands = buildCommands({
    navItems: getNavItems(user?.is_superuser),
    navigate: (path) => navigate({ to: path }),
    logout,
    setTheme,
  })
  const results = filterCommands(commands, query)

  // Global Cmd/Ctrl+K toggle.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (isPaletteShortcut(event)) {
        event.preventDefault()
        setOpen((previous) => !previous)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  // Each time the palette opens, start from an empty query.
  useEffect(() => {
    if (open) {
      setQuery("")
      setActive(0)
    }
  }, [open])

  // Keep the highlighted option visible while arrowing through the list.
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [active])

  const runCommand = (command: Command) => {
    setOpen(false)
    command.run()
  }

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActive((index) => nextIndex(index, 1, results.length))
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActive((index) => nextIndex(index, -1, results.length))
    } else if (event.key === "Enter") {
      event.preventDefault()
      const command = results[active]
      if (command) runCommand(command)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a page, account action, or theme.
        </DialogDescription>
        <Input
          autoFocus
          role="combobox"
          aria-expanded={true}
          aria-controls="command-palette-list"
          aria-activedescendant={
            results[active] ? optionId(active) : undefined
          }
          placeholder="Type a command or search..."
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onInputKeyDown}
          className="h-12 rounded-none border-0 border-b shadow-none focus-visible:ring-0"
        />
        <div
          ref={listRef}
          id="command-palette-list"
          role="listbox"
          className="max-h-80 overflow-y-auto p-1"
        >
          {results.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              No matching commands.
            </p>
          ) : (
            results.map((command, index) => (
              <button
                key={command.id}
                id={optionId(index)}
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseMove={() => setActive(index)}
                onClick={() => runCommand(command)}
                className="flex w-full cursor-default items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
              >
                <span>{command.title}</span>
                <span className="text-xs text-muted-foreground">
                  {command.group}
                </span>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
