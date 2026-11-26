import type { LucideIcon } from "lucide-react"
import { useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { filterCommands } from "@/lib/filterCommands"
import { cn } from "@/lib/utils"

export type PaletteCommand = {
  id: string
  title: string
  keywords?: string[]
  icon?: LucideIcon
  onSelect: () => void
}

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: PaletteCommand[]
}

export function CommandPalette({
  open,
  onOpenChange,
  commands,
}: CommandPaletteProps) {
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
        {/* Mounted only while open, so query/selection reset on each open. */}
        <PaletteBody
          commands={commands}
          onRun={(command) => {
            onOpenChange(false)
            command.onSelect()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function PaletteBody({
  commands,
  onRun,
}: {
  commands: PaletteCommand[]
  onRun: (command: PaletteCommand) => void
}) {
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)
  const results = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  )
  const active = Math.min(selected, Math.max(results.length - 1, 0))

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (results.length === 0) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelected((active + 1) % results.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelected((active - 1 + results.length) % results.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      onRun(results[active])
    }
  }

  return (
    <div>
      <input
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
          setSelected(0)
        }}
        onKeyDown={onKeyDown}
        className="w-full border-b bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground"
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
            id={`command-${command.id}`}
            role="option"
            aria-selected={i === active}
            onMouseMove={() => setSelected(i)}
            onClick={() => onRun(command)}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm",
              i === active && "bg-accent text-accent-foreground",
            )}
          >
            {command.icon && <command.icon className="size-4" />}
            {command.title}
          </li>
        ))}
      </ul>
    </div>
  )
}
