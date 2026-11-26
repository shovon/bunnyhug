import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  type LucideIcon,
  Monitor,
  Moon,
  Search,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

export type Command = {
  id: string
  group: string
  title: string
  icon: LucideIcon
  keywords?: string
  run: () => void
}

// Every whitespace-separated term must appear somewhere in the command's text.
// ken: linear scan over the command list; rank by score when n > 500 measured.
export function filterCommands(commands: Command[], query: string): Command[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return commands
  return commands.filter((cmd) => {
    const text = `${cmd.group} ${cmd.title} ${cmd.keywords ?? ""}`.toLowerCase()
    return terms.every((term) => text.includes(term))
  })
}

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
          Search for a page or an action
        </DialogDescription>
        <PaletteBody onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

// Mounted only while open (Radix unmounts closed content), so query and
// selection reset on every open for free.
function PaletteBody({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const commands: Command[] = [
    {
      id: "nav-dashboard",
      group: "Navigate",
      title: "Dashboard",
      icon: Home,
      keywords: "home",
      run: () => navigate({ to: "/" }),
    },
    {
      id: "nav-items",
      group: "Navigate",
      title: "Items",
      icon: Briefcase,
      run: () => navigate({ to: "/items" }),
    },
    ...(user?.is_superuser
      ? [
          {
            id: "nav-admin",
            group: "Navigate",
            title: "Admin",
            icon: Users,
            keywords: "users",
            run: () => navigate({ to: "/admin" }),
          },
        ]
      : []),
    {
      id: "nav-settings",
      group: "Account",
      title: "User Settings",
      icon: Settings,
      keywords: "profile password",
      run: () => navigate({ to: "/settings" }),
    },
    {
      id: "theme-light",
      group: "Appearance",
      title: "Light theme",
      icon: Sun,
      keywords: "theme light",
      run: () => setTheme("light"),
    },
    {
      id: "theme-dark",
      group: "Appearance",
      title: "Dark theme",
      icon: Moon,
      keywords: "theme dark",
      run: () => setTheme("dark"),
    },
    {
      id: "theme-system",
      group: "Appearance",
      title: "System theme",
      icon: Monitor,
      keywords: "theme system auto",
      run: () => setTheme("system"),
    },
    {
      id: "logout",
      group: "Account",
      title: "Log Out",
      icon: LogOut,
      keywords: "sign out",
      run: () => logout(),
    },
  ]

  const filtered = filterCommands(commands, query)
  const current = Math.min(active, Math.max(filtered.length - 1, 0))

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${current}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [current])

  const runCommand = (cmd: Command) => {
    cmd.run()
    onClose()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (filtered.length === 0) return
      const step = e.key === "ArrowDown" ? 1 : -1
      setActive((current + step + filtered.length) % filtered.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      const cmd = filtered[current]
      if (cmd) runCommand(cmd)
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          placeholder="Type a command or search..."
          aria-label="Search commands"
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul ref={listRef} className="max-h-80 overflow-y-auto p-2">
        {filtered.length === 0 && (
          <li className="py-6 text-center text-sm text-muted-foreground">
            No results.
          </li>
        )}
        {filtered.map((cmd, i) => (
          <li key={cmd.id}>
            <button
              type="button"
              data-index={i}
              onMouseEnter={() => setActive(i)}
              onClick={() => runCommand(cmd)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm",
                i === current && "bg-accent text-accent-foreground",
              )}
            >
              <cmd.icon className="size-4 text-muted-foreground" />
              <span className="flex-1">{cmd.title}</span>
              <span className="text-xs text-muted-foreground">{cmd.group}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

export default CommandPalette
