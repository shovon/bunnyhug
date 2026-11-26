import { CornerDownLeft, Search } from "lucide-react"
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { filterByQuery } from "@/lib/commandPalette/search"
import { cn } from "@/lib/utils"
import type { Command } from "./buildLayoutCommands"

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: readonly Command[]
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
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        {/* Mounted only while open, so query and selection reset each time. */}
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
  const baseId = useId()

  const results = useMemo(
    () => filterByQuery(commands, query),
    [commands, query],
  )

  const selected = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1)
  const optionId = (index: number) => `${baseId}-option-${index}`

  useEffect(() => {
    if (selected < 0) return
    document
      .getElementById(optionId(selected))
      ?.scrollIntoView({ block: "nearest" })
    // optionId is derived from baseId, which is stable for the mount.
    // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  }, [selected])

  const move = (delta: number) => {
    if (results.length === 0) return
    setActiveIndex((selected + delta + results.length) % results.length)
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        move(1)
        break
      case "ArrowUp":
        event.preventDefault()
        move(-1)
        break
      case "Enter": {
        event.preventDefault()
        const command = results[selected]
        if (command) onRun(command)
        break
      }
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          type="text"
          role="combobox"
          aria-expanded={true}
          aria-controls={`${baseId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={
            selected >= 0 ? optionId(selected) : undefined
          }
          aria-label="Search commands"
          placeholder="Type a command or search…"
          autoComplete="off"
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={onKeyDown}
          data-testid="command-palette-input"
          className="h-12 w-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
        />
      </div>
      <ul
        id={`${baseId}-list`}
        role="listbox"
        aria-label="Commands"
        className="max-h-80 overflow-y-auto p-1"
      >
        {results.length === 0 ? (
          <li className="py-6 text-center text-sm text-muted-foreground">
            No commands found.
          </li>
        ) : (
          results.map((command, index) => {
            const isActive = index === selected
            return (
              <li
                key={command.id}
                id={optionId(index)}
                role="option"
                aria-selected={isActive}
                data-testid="command-palette-option"
                onMouseMove={() => {
                  if (!isActive) setActiveIndex(index)
                }}
                onClick={() => onRun(command)}
                className={cn(
                  "flex cursor-default items-center gap-2 rounded-sm px-2 py-2 text-sm select-none",
                  isActive && "bg-accent text-accent-foreground",
                )}
              >
                {command.icon && (
                  <command.icon className="size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="truncate">{command.title}</span>
                <span className="ml-auto pl-4 text-xs text-muted-foreground">
                  {command.group}
                </span>
                {isActive && (
                  <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />
                )}
              </li>
            )
          })
        )}
      </ul>
    </>
  )
}

export default CommandPalette
