import { Search } from "lucide-react"
import { type KeyboardEvent, useEffect, useId, useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { type Command, filterCommands } from "@/lib/commandSearch"
import { cn } from "@/lib/utils"

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: readonly Command[]
}

/**
 * Searchable command menu. Controlled: the parent owns `open`. Inner state
 * (query, highlighted row) lives in the body, which Radix unmounts on close,
 * so every opening starts fresh.
 */
export function CommandPalette({
  open,
  onOpenChange,
  commands,
}: CommandPaletteProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it
        </DialogDescription>
        <CommandPaletteBody
          commands={commands}
          onRun={(command) => {
            onOpenChange(false)
            command.run()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

interface CommandPaletteBodyProps {
  commands: readonly Command[]
  onRun: (command: Command) => void
}

function CommandPaletteBody({ commands, onRun }: CommandPaletteBodyProps) {
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const listId = useId()

  const results = useMemo(() => filterCommands(commands, query), [commands, query])
  const current = Math.min(activeIndex, Math.max(results.length - 1, 0))

  const optionId = (command: Command) => `${listId}-${command.id}`
  const activeCommand = results[current]
  const activeOptionId = activeCommand ? optionId(activeCommand) : undefined

  useEffect(() => {
    if (!activeOptionId) return
    document
      .getElementById(activeOptionId)
      ?.scrollIntoView?.({ block: "nearest" })
  }, [activeOptionId])

  const handleQueryChange = (value: string) => {
    setQuery(value)
    setActiveIndex(0)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return

    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActiveIndex((current + 1) % results.length)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActiveIndex((current - 1 + results.length) % results.length)
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (activeCommand) onRun(activeCommand)
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={activeOptionId}
          aria-label="Search commands"
          placeholder="Type a command or search…"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
          onKeyDown={handleKeyDown}
          data-testid="command-palette-input"
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label="Commands"
        className="max-h-80 overflow-y-auto p-1"
      >
        {results.length === 0 ? (
          <li className="px-3 py-6 text-center text-sm text-muted-foreground">
            No results found.
          </li>
        ) : (
          results.map((command, index) => {
            const isActive = index === current
            return (
              <li
                key={command.id}
                id={optionId(command)}
                role="option"
                aria-selected={isActive}
                data-testid="command-palette-item"
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => onRun(command)}
                className={cn(
                  "flex cursor-default items-center gap-2 rounded-sm px-2 py-2 text-sm",
                  isActive && "bg-accent text-accent-foreground",
                )}
              >
                {command.icon && (
                  <command.icon className="size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="flex-1 truncate">{command.title}</span>
                {command.group && (
                  <span className="text-xs text-muted-foreground">
                    {command.group}
                  </span>
                )}
                {command.shortcut && (
                  <kbd className="rounded border px-1.5 font-mono text-xs text-muted-foreground">
                    {command.shortcut}
                  </kbd>
                )}
              </li>
            )
          })
        )}
      </ul>
    </>
  )
}
