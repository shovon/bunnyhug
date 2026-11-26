import type { LucideIcon } from "lucide-react"
import * as React from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { filterCommands } from "@/lib/filterCommands"
import { cn } from "@/lib/utils"

export type Command = {
  id: string
  title: string
  keywords?: string[]
  icon?: LucideIcon
  run: () => void
}

interface CommandPaletteProps {
  commands: Command[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandPalette({
  commands,
  open,
  onOpenChange,
}: CommandPaletteProps) {
  const [query, setQuery] = React.useState("")
  const [active, setActive] = React.useState(0)

  const results = React.useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  )

  React.useEffect(() => {
    if (!open) {
      setQuery("")
      setActive(0)
    }
  }, [open])

  const execute = (command: Command | undefined) => {
    if (!command) return
    onOpenChange(false)
    command.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((i) => (results.length ? (i + 1) % results.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) =>
        results.length ? (i - 1 + results.length) % results.length : 0,
      )
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(results[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <input
          // biome-ignore lint/a11y/noAutofocus: palette input should take focus on open
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="command-palette-list"
          aria-activedescendant={
            results[active] ? `command-${results[active].id}` : undefined
          }
          placeholder="Type a command or search..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none"
        />
        <ul
          id="command-palette-list"
          role="listbox"
          className="max-h-72 overflow-y-auto p-2"
        >
          {results.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">
              No results found.
            </li>
          )}
          {results.map((command, i) => (
            <li
              key={command.id}
              id={`command-${command.id}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => execute(command)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              {command.icon && <command.icon className="size-4" />}
              <span>{command.title}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
