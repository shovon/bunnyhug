import { Search } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { type Command, filterCommands } from "@/lib/commandPalette/commands"
import { cn } from "@/lib/utils"

type CommandPaletteProps = {
  commands: readonly Command[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

// Generic presentational palette: knows nothing about the app's commands.
// Inner body is mounted only while open, so query/selection reset on each open.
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
        data-testid="command-palette"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Command palette</DialogTitle>
          <DialogDescription>Search for a page or an action</DialogDescription>
        </DialogHeader>
        <PaletteBody commands={commands} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const LIST_ID = "command-palette-list"
const optionId = (index: number) => `command-palette-option-${index}`

function PaletteBody({
  commands,
  onClose,
}: {
  commands: readonly Command[]
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const results = useMemo(() => filterCommands(commands, query), [commands, query])
  const count = results.length
  const activeIndex = count === 0 ? -1 : Math.min(selected, count - 1)

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  const runAt = (index: number) => {
    const command = results[index]
    if (!command) return
    onClose()
    command.run()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && count > 0) {
      event.preventDefault()
      setSelected((activeIndex + 1) % count)
    } else if (event.key === "ArrowUp" && count > 0) {
      event.preventDefault()
      setSelected((activeIndex - 1 + count) % count)
    } else if (event.key === "Enter") {
      event.preventDefault()
      runAt(activeIndex)
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          aria-label="Search commands"
          placeholder="Type a command or search…"
          role="combobox"
          aria-expanded="true"
          aria-controls={LIST_ID}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSelected(0)
          }}
          onKeyDown={handleKeyDown}
          data-testid="command-palette-input"
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul
        id={LIST_ID}
        ref={listRef}
        role="listbox"
        className="max-h-80 overflow-y-auto p-1"
      >
        {count === 0 ? (
          <li className="px-3 py-6 text-center text-sm text-muted-foreground">
            No results
          </li>
        ) : (
          results.map((command, index) => (
            <li
              key={command.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              onMouseMove={() => setSelected(index)}
              onClick={() => runAt(index)}
              data-testid="command-palette-item"
              className={cn(
                "flex cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-2 text-sm",
                index === activeIndex && "bg-accent text-accent-foreground",
              )}
            >
              <span>{command.title}</span>
              <span className="text-xs text-muted-foreground">
                {command.group}
              </span>
            </li>
          ))
        )}
      </ul>
    </>
  )
}
