import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  type LucideIcon,
  Monitor,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useTheme } from "@/components/theme-provider"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

type Command = {
  id: string
  title: string
  group: string
  icon: LucideIcon
  keywords?: string
  run: () => void
}

// Every whitespace-separated term must appear in the command's text.
// ken: linear scan over a dozen commands; index only if the list grows past ~1k.
function filterCommands(commands: Command[], query: string): Command[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return commands.filter((cmd) => {
    const text = `${cmd.title} ${cmd.group} ${cmd.keywords ?? ""}`.toLowerCase()
    return terms.every((term) => text.includes(term))
  })
}

// Ctrl/Cmd+K toggles. The body unmounts when closed, so its query resets on each open.
export function CommandPalette() {
  const [open, setOpen] = useState(false)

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

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search pages and actions
        </DialogDescription>
        <PaletteBody onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function PaletteBody({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  const commands: Command[] = [
    {
      id: "dashboard",
      title: "Go to Dashboard",
      group: "Navigation",
      icon: Home,
      keywords: "home",
      run: () => navigate({ to: "/" }),
    },
    {
      id: "items",
      title: "Go to Items",
      group: "Navigation",
      icon: Briefcase,
      run: () => navigate({ to: "/items" }),
    },
    ...(user?.is_superuser
      ? [
          {
            id: "admin",
            title: "Go to Admin",
            group: "Navigation",
            icon: Users,
            keywords: "users",
            run: () => navigate({ to: "/admin" }),
          },
        ]
      : []),
    {
      id: "settings",
      title: "Open User Settings",
      group: "Account",
      icon: Settings,
      keywords: "profile password",
      run: () => navigate({ to: "/settings" }),
    },
    {
      id: "theme-light",
      title: "Light theme",
      group: "Appearance",
      icon: Sun,
      keywords: "mode",
      run: () => setTheme("light"),
    },
    {
      id: "theme-dark",
      title: "Dark theme",
      group: "Appearance",
      icon: Moon,
      keywords: "mode",
      run: () => setTheme("dark"),
    },
    {
      id: "theme-system",
      title: "System theme",
      group: "Appearance",
      icon: Monitor,
      keywords: "mode",
      run: () => setTheme("system"),
    },
    {
      id: "logout",
      title: "Log out",
      group: "Account",
      icon: LogOut,
      run: logout,
    },
  ]

  const matches = filterCommands(commands, query)

  const runCommand = (cmd: Command) => {
    onDone()
    cmd.run()
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (matches.length === 0) return
      const step = e.key === "ArrowDown" ? 1 : -1
      setActive((active + step + matches.length) % matches.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      const cmd = matches[active]
      if (cmd) runCommand(cmd)
    }
  }

  return (
    <>
      <Input
        autoFocus
        role="combobox"
        aria-label="Search commands"
        aria-expanded
        aria-controls="command-palette-list"
        aria-activedescendant={
          matches[active] ? `command-${matches[active].id}` : undefined
        }
        placeholder="Type a command or search..."
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        className="h-12 rounded-none border-0 border-b px-4 shadow-none focus-visible:ring-0"
      />
      <ul
        id="command-palette-list"
        role="listbox"
        className="max-h-80 overflow-y-auto p-2"
      >
        {matches.length === 0 ? (
          <li className="px-2 py-6 text-center text-sm text-muted-foreground">
            No results
          </li>
        ) : (
          matches.map((cmd, i) => (
            <li
              key={cmd.id}
              id={`command-${cmd.id}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => runCommand(cmd)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              <cmd.icon className="size-4 text-muted-foreground" />
              <span className="flex-1">{cmd.title}</span>
              <span className="text-xs text-muted-foreground">{cmd.group}</span>
            </li>
          ))
        )}
      </ul>
    </>
  )
}
