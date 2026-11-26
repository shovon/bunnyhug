import { CornerDownLeft, Search } from "lucide-react"
import { type KeyboardEvent, useEffect, useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { filterCommands } from "@/lib/commandPalette/filter"
import type { Command } from "@/lib/commandPalette/types"

export interface CommandPaletteProps {
  commands: readonly Command[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

const optionId = (command: Command) => `command-palette-option-${command.id}`

// Rendered inside DialogContent, so Radix unmounts it on close and the query
// and selection reset each time the palette opens.
function CommandPaletteBody({
  commands,
  onOpenChange,
}: Omit<CommandPaletteProps, "open">) {
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)

  const results = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  )
  const selectedIndex = Math.min(activeIndex, Math.max(results.length - 1, 0))
  const activeCommand = results[selectedIndex]

  useEffect(() => {
    if (!activeCommand) return
    document
      .getElementById(optionId(activeCommand))
      ?.scrollIntoView?.({ block: "nearest" })
  }, [activeCommand])

  const execute = (command: Command) => {
    onOpenChange(false)
    command.run()
  }

  const moveSelection = (delta: number) => {
    if (results.length === 0) return
    setActiveIndex(
      (selectedIndex + delta + results.length) % results.length,
    )
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        moveSelection(1)
        break
      case "ArrowUp":
        event.preventDefault()
        moveSelection(-1)
        break
      case "Enter":
        if (activeCommand) {
          event.preventDefault()
          execute(activeCommand)
        }
        break
    }
  }

  return (
    <>
      <DialogHeader className="sr-only">
        <DialogTitle>Command palette</DialogTitle>
        <DialogDescription>
          Search for a page or action and press Enter to run it.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-palette-listbox"
          aria-activedescendant={
            activeCommand ? optionId(activeCommand) : undefined
          }
          aria-autocomplete="list"
          data-testid="command-palette-input"
          placeholder="Type a command or search..."
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={handleKeyDown}
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>

      <div
        id="command-palette-listbox"
        role="listbox"
        data-testid="command-palette-list"
        className="max-h-80 overflow-y-auto p-2"
      >
        {results.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No results found.
          </p>
        ) : (
          results.map((command, index) => {
            const previous = results[index - 1]
            const showGroup =
              command.group !== undefined && command.group !== previous?.group
            const isActive = index === selectedIndex

            return (
              <div key={command.id}>
                {showGroup && (
                  <div
                    role="presentation"
                    className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
                  >
                    {command.group}
                  </div>
                )}
                <div
                  id={optionId(command)}
                  role="option"
                  aria-selected={isActive}
                  data-testid="command-palette-option"
                  onMouseMove={() => setActiveIndex(index)}
                  onClick={() => execute(command)}
                  className={cn(
                    "flex cursor-default items-center gap-2 rounded-sm px-2 py-2 text-sm",
                    isActive && "bg-accent text-accent-foreground",
                  )}
                >
                  {command.icon && (
                    <command.icon className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className="flex-1 truncate">{command.title}</span>
                  {isActive && (
                    <CornerDownLeft className="size-3.5 text-muted-foreground" />
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </>
  )
}

export function CommandPalette({
  commands,
  open,
  onOpenChange,
}: CommandPaletteProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <CommandPaletteBody commands={commands} onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
