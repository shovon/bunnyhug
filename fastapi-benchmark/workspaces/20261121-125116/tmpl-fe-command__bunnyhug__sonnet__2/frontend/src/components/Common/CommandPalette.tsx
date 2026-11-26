import type { LucideIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { searchCommands } from "@/lib/searchCommands"

export type Command = {
  id: string
  title: string
  icon?: LucideIcon
  keywords?: string[]
  run: () => void
}

interface CommandPaletteProps {
  commands: Command[]
}

/** Searchable command menu. Toggles with Cmd/Ctrl+K. */
export function CommandPalette({ commands }: CommandPaletteProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  const results = useMemo(
    () => searchCommands(commands, query),
    [commands, query],
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setActive(0)
    }
  }

  const execute = (command: Command | undefined) => {
    if (!command) return
    handleOpenChange(false)
    command.run()
  }

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => (results.length ? (a + 1) % results.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) =>
        results.length ? (a - 1 + results.length) % results.length : 0,
      )
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(results[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <Input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="command-palette-list"
          placeholder="Type a command or search..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onInputKeyDown}
          className="rounded-b-none border-0 border-b shadow-none focus-visible:ring-0"
        />
        <ul
          id="command-palette-list"
          role="listbox"
          className="max-h-72 overflow-y-auto p-1"
        >
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              No results found.
            </li>
          )}
          {results.map((command, i) => (
            <li
              key={command.id}
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              onMouseMove={() => setActive(i)}
              onClick={() => execute(command)}
              onKeyDown={(e) => e.key === "Enter" && execute(command)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm",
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
