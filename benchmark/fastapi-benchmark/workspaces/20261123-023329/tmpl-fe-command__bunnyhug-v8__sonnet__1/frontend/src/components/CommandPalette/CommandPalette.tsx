import { useNavigate } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"
import {
  availableCommands,
  type Command,
  filterCommands,
  moveSelection,
} from "./rules"

export function CommandPalette() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)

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

  const results = useMemo(
    () => filterCommands(availableCommands(!!user?.is_superuser), query),
    [user?.is_superuser, query],
  )

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setSelected(0)
  }

  const run = (command: Command) => {
    onOpenChange(false)
    if (command.action.kind === "navigate") {
      navigate({ to: command.action.to })
    } else {
      setTheme(command.action.theme)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setSelected((s) =>
        moveSelection(s, e.key === "ArrowDown" ? 1 : -1, results.length),
      )
    } else if (e.key === "Enter" && results[selected]) {
      e.preventDefault()
      run(results[selected])
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-2 p-2 sm:max-w-lg"
        onKeyDown={onKeyDown}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <Input
          autoFocus
          placeholder="Type a command or search..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelected(0)
          }}
        />
        <ul role="listbox" className="max-h-72 overflow-y-auto">
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              No results found.
            </li>
          )}
          {results.map((command, i) => (
            <li
              key={command.id}
              role="option"
              aria-selected={i === selected}
              className={cn(
                "flex cursor-pointer items-center justify-between rounded-sm px-3 py-2 text-sm",
                i === selected && "bg-accent text-accent-foreground",
              )}
              onMouseMove={() => setSelected(i)}
              onClick={() => run(command)}
            >
              <span>{command.title}</span>
              <span className="text-xs text-muted-foreground">
                {command.group}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
