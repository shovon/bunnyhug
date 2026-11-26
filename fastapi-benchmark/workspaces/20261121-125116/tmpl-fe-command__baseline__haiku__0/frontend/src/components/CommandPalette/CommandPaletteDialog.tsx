import { Search } from "lucide-react"
import { useEffect, useId, useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { type Command, filterCommands } from "./search"

interface CommandPaletteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: Command[]
}

export function CommandPaletteDialog({
  open,
  onOpenChange,
  commands,
}: CommandPaletteDialogProps) {
  const runCommand = (command: Command) => {
    onOpenChange(false)
    command.perform()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a page, theme, or action and press Enter to run it.
        </DialogDescription>
        {/* The body is only mounted while the dialog is open, so the query
            and highlighted row reset automatically on each open. */}
        <CommandPaletteBody commands={commands} onSelect={runCommand} />
      </DialogContent>
    </Dialog>
  )
}

interface CommandPaletteBodyProps {
  commands: Command[]
  onSelect: (command: Command) => void
}

function CommandPaletteBody({ commands, onSelect }: CommandPaletteBodyProps) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listId = useId()

  const results = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  )

  // Clamp in case the result list shrank since the last keypress.
  const activeIndex =
    results.length > 0 ? Math.min(active, results.length - 1) : -1
  const optionId = (index: number) => `${listId}-option-${index}`

  useEffect(() => {
    if (activeIndex < 0) return
    document
      .getElementById(`${listId}-option-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" })
  }, [activeIndex, listId])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        setActive((activeIndex + 1) % results.length)
        break
      case "ArrowUp":
        event.preventDefault()
        setActive((activeIndex - 1 + results.length) % results.length)
        break
      case "Enter": {
        event.preventDefault()
        const command = results[activeIndex]
        if (command) onSelect(command)
        break
      }
      default:
        break
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          aria-label="Search commands"
          placeholder="Type a command or search..."
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={handleKeyDown}
          data-testid="command-palette-input"
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label="Commands"
        className="max-h-80 overflow-y-auto p-2"
      >
        {results.length === 0 ? (
          <li className="py-6 text-center text-sm text-muted-foreground">
            No results found.
          </li>
        ) : (
          results.map((command, index) => {
            const Icon = command.icon
            const isActive = index === activeIndex
            const showGroup =
              !query && (index === 0 || results[index - 1].group !== command.group)

            return (
              <li key={command.id} role="presentation">
                {showGroup && (
                  <div className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                    {command.group}
                  </div>
                )}
                <div
                  id={optionId(index)}
                  role="option"
                  aria-selected={isActive}
                  data-testid="command-palette-item"
                  onMouseMove={() => setActive(index)}
                  onClick={() => onSelect(command)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm",
                    isActive && "bg-accent text-accent-foreground",
                  )}
                >
                  {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="flex-1 truncate">{command.title}</span>
                  {query && (
                    // Group headings are hidden while searching, so label the row instead.
                    <span className="text-xs text-muted-foreground">
                      {command.group}
                    </span>
                  )}
                </div>
              </li>
            )
          })
        )}
      </ul>
    </>
  )
}
