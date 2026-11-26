import type { LucideIcon } from "lucide-react"
import { Search } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { rankItems } from "@/lib/searchRank"

export type CommandItem = {
  id: string
  label: string
  icon?: LucideIcon
  group?: string
  keywords?: string[]
  onSelect: () => void
}

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: readonly CommandItem[]
  placeholder?: string
}

export function CommandPalette({
  open,
  onOpenChange,
  commands,
  placeholder = "Type a command or search...",
}: CommandPaletteProps) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  const results = useMemo(
    () =>
      rankItems(commands, query, (c) => [c.label, ...(c.keywords ?? [])]),
    [commands, query],
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open/query change
  useEffect(() => {
    setActive(0)
  }, [query, open])

  useEffect(() => {
    if (!open) setQuery("")
  }, [open])

  const run = (cmd: CommandItem) => {
    onOpenChange(false)
    cmd.onSelect()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (results.length === 0) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((i) => (i + 1) % results.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) => (i - 1 + results.length) % results.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      run(results[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-label="Search commands"
            data-testid="command-palette-input"
            className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div role="listbox" className="max-h-80 overflow-y-auto p-1">
          {results.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </p>
          )}
          {results.map((cmd, i) => {
            const showGroup = cmd.group && cmd.group !== results[i - 1]?.group
            return (
              <div key={cmd.id}>
                {showGroup && (
                  <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                    {cmd.group}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  onMouseMove={() => setActive(i)}
                  onClick={() => run(cmd)}
                  onKeyDown={undefined}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                    i === active && "bg-accent text-accent-foreground",
                  )}
                >
                  {cmd.icon && <cmd.icon className="size-4" />}
                  <span>{cmd.label}</span>
                </div>
              </div>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
