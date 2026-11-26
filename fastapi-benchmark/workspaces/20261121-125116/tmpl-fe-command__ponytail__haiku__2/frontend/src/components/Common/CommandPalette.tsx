import { useNavigate } from "@tanstack/react-router"
import { Briefcase, Home, LogOut, Settings, Users } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { type KeyboardEvent, useEffect, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"

type Command = { title: string; icon: LucideIcon; run: () => void }

export function filterCommands<T extends { title: string }>(
  commands: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase()
  return commands.filter((c) => c.title.toLowerCase().includes(q))
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const go = (to: string) => () => navigate({ to })
  const commands: Command[] = [
    { title: "Dashboard", icon: Home, run: go("/") },
    { title: "Items", icon: Briefcase, run: go("/items") },
    ...(user?.is_superuser
      ? [{ title: "Admin", icon: Users, run: go("/admin") }]
      : []),
    { title: "User Settings", icon: Settings, run: go("/settings") },
    { title: "Log out", icon: LogOut, run: logout },
  ]
  const matches = filterCommands(commands, query)
  const index = Math.min(active, matches.length - 1)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setActive(0)
  }

  const choose = (cmd: Command) => {
    handleOpenChange(false)
    cmd.run()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive(Math.min(index + 1, matches.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive(Math.max(index - 1, 0))
    } else if (e.key === "Enter" && matches[index]) {
      e.preventDefault()
      choose(matches[index])
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="top-[20%] translate-y-0 gap-2 p-2 sm:max-w-md">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <Input
          autoFocus
          placeholder="Type a command..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded={true}
          aria-controls="command-palette-list"
          aria-activedescendant={
            matches[index] ? `command-${index}` : undefined
          }
        />
        <ul id="command-palette-list" role="listbox" className="flex flex-col">
          {matches.map((cmd, i) => (
            <li
              key={cmd.title}
              id={`command-${i}`}
              role="option"
              aria-selected={i === index}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(cmd)}
              className={`flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm ${
                i === index ? "bg-accent text-accent-foreground" : ""
              }`}
            >
              <cmd.icon className="size-4" />
              {cmd.title}
            </li>
          ))}
          {matches.length === 0 && (
            <li className="text-muted-foreground px-3 py-2 text-sm">
              No commands found.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
