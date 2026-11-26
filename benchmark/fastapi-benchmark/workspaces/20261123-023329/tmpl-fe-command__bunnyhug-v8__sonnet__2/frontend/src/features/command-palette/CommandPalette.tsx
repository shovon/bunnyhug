import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"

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
} from "./commands"

export function CommandPalette() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)

  const results = filterCommands(
    availableCommands(Boolean(user?.is_superuser)),
    query,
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

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setSelected(0)
  }

  const run = (command: Command) => {
    onOpenChange(false)
    if (command.kind === "navigate") navigate({ to: command.path })
    else logout()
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
      <DialogContent showCloseButton={false} className="gap-2 p-2">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <Input
          autoFocus
          placeholder="Type a command..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelected(0)
          }}
          onKeyDown={onKeyDown}
        />
        <ul role="listbox" className="max-h-72 overflow-y-auto">
          {results.map((c, i) => (
            <li
              key={c.title}
              role="option"
              aria-selected={i === selected}
              className={cn(
                "cursor-pointer rounded-sm px-3 py-2 text-sm",
                i === selected && "bg-accent text-accent-foreground",
              )}
              onMouseEnter={() => setSelected(i)}
              onClick={() => run(c)}
            >
              {c.title}
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              No results.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
