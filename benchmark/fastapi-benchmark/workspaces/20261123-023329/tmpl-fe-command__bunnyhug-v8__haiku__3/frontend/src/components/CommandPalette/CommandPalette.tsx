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
import { cn } from "@/lib/utils"
import useAuth from "@/hooks/useAuth"
import { buildCommands, type Command, matchCommands } from "./commands"

const LIST_ID = "command-palette-list"

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const isSuperuser = user?.is_superuser
  const commands = useMemo(
    () =>
      buildCommands({
        isSuperuser,
        navigate: (to) => navigate({ to }),
        setTheme,
        logout,
      }),
    [isSuperuser, navigate, setTheme, logout]
  )

  const results = matchCommands(commands, query)
  const selected = Math.min(active, Math.max(results.length - 1, 0))

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((isOpen) => !isOpen)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setActive(0)
  }

  const runCommand = (command: Command) => {
    handleOpenChange(false)
    command.run()
  }

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return

    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActive((selected + 1) % results.length)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActive((selected - 1 + results.length) % results.length)
    } else if (event.key === "Enter") {
      event.preventDefault()
      runCommand(results[selected])
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a page, theme, or action and run it.
        </DialogDescription>
        <Input
          autoFocus
          role="combobox"
          aria-expanded={open}
          aria-controls={LIST_ID}
          aria-activedescendant={
            results[selected] ? `cmd-${results[selected].id}` : undefined
          }
          aria-autocomplete="list"
          placeholder="Type a command or search…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={handleInputKeyDown}
          className="h-12 rounded-none border-0 border-b shadow-none focus-visible:ring-0"
        />
        <ul id={LIST_ID} role="listbox" className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="text-muted-foreground px-3 py-6 text-center text-sm">
              No commands found.
            </li>
          ) : (
            results.map((command, index) => (
              <li
                key={command.id}
                id={`cmd-${command.id}`}
                role="option"
                aria-selected={index === selected}
                onMouseEnter={() => setActive(index)}
                onClick={() => runCommand(command)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm",
                  index === selected && "bg-accent text-accent-foreground"
                )}
              >
                {command.icon && (
                  <command.icon className="text-muted-foreground size-4" />
                )}
                <span className="flex-1">{command.title}</span>
                <span className="text-muted-foreground text-xs">
                  {command.group}
                </span>
              </li>
            ))
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
