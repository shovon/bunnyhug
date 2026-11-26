import { useNavigate } from "@tanstack/react-router"
import { LogOut, Monitor, Moon, Search, Settings, Sun } from "lucide-react"
import { useEffect, useState } from "react"

import { navItems } from "@/components/Sidebar/navItems"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"
import { type Command, filterCommands, moveCursor } from "./commands"

const optionId = (id: string) => `command-palette-option-${id}`

function useCommands(): Command[] {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

  return [
    ...navItems(user).map((item) => ({
      id: `nav:${item.path}`,
      title: item.title,
      group: "Navigation",
      icon: item.icon,
      keywords: ["go", "page"],
      run: () => navigate({ to: item.path }),
    })),
    {
      id: "nav:/settings",
      title: "User Settings",
      group: "Navigation",
      icon: Settings,
      keywords: ["go", "profile", "password", "account"],
      run: () => navigate({ to: "/settings" }),
    },
    {
      id: "theme:light",
      title: "Light theme",
      group: "Appearance",
      icon: Sun,
      keywords: ["mode"],
      run: () => setTheme("light"),
    },
    {
      id: "theme:dark",
      title: "Dark theme",
      group: "Appearance",
      icon: Moon,
      keywords: ["mode"],
      run: () => setTheme("dark"),
    },
    {
      id: "theme:system",
      title: "System theme",
      group: "Appearance",
      icon: Monitor,
      keywords: ["mode"],
      run: () => setTheme("system"),
    },
    {
      id: "account:logout",
      title: "Log out",
      group: "Account",
      icon: LogOut,
      keywords: ["sign out", "logout"],
      run: logout,
    },
  ]
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [cursor, setCursor] = useState(0)
  const results = filterCommands(useCommands(), query)
  const active = results[cursor]

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  useEffect(() => {
    if (active) {
      document
        .getElementById(optionId(active.id))
        ?.scrollIntoView({ block: "nearest" })
    }
  }, [active])

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setQuery("")
      setCursor(0)
    }
  }

  const execute = (command: Command) => {
    onOpenChange(false)
    command.run()
  }

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setCursor((i) =>
        moveCursor(i, e.key === "ArrowDown" ? 1 : -1, results.length),
      )
    } else if (e.key === "Enter" && active) {
      e.preventDefault()
      execute(active)
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground"
        onClick={() => setOpen(true)}
        data-testid="command-palette-trigger"
      >
        <Search />
        <span className="hidden sm:inline">Search commands…</span>
        <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">
          ⌘K
        </kbd>
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="gap-0 overflow-hidden p-0"
          data-testid="command-palette"
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Search for a command to run
          </DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              role="combobox"
              aria-expanded
              aria-controls="command-palette-list"
              aria-activedescendant={active ? optionId(active.id) : undefined}
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              placeholder="Type a command or search…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setCursor(0)
              }}
              onKeyDown={onInputKeyDown}
            />
          </div>
          <div
            id="command-palette-list"
            role="listbox"
            className="max-h-80 overflow-y-auto p-1"
          >
            {results.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No results found.
              </p>
            ) : (
              results.map((command, i) => (
                <div key={command.id}>
                  {command.group !== results[i - 1]?.group && (
                    <div className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                      {command.group}
                    </div>
                  )}
                  {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard is handled by the combobox input via aria-activedescendant */}
                  <div
                    id={optionId(command.id)}
                    role="option"
                    tabIndex={-1}
                    aria-selected={i === cursor}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                      i === cursor && "bg-accent text-accent-foreground",
                    )}
                    onMouseMove={() => setCursor(i)}
                    onClick={() => execute(command)}
                  >
                    <command.icon className="size-4 text-muted-foreground" />
                    {command.title}
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
