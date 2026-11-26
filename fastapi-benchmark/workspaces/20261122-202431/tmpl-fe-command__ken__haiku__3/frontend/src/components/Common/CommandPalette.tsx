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
import { type KeyboardEvent, useEffect, useRef, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"

type Command = {
  title: string
  group: string
  keywords?: string
  icon: LucideIcon
  run: () => void
}

// Ctrl/Cmd+K toggles the palette. The body is unmounted on close, so each
// open starts with an empty query and the first item selected.
export function CommandPalette() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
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
          Search for a page or action and press Enter to run it.
        </DialogDescription>
        <PaletteBody onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function PaletteBody({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const commands: Command[] = [
    {
      title: "Dashboard",
      group: "Navigate",
      keywords: "home",
      icon: Home,
      run: () => navigate({ to: "/" }),
    },
    {
      title: "Items",
      group: "Navigate",
      icon: Briefcase,
      run: () => navigate({ to: "/items" }),
    },
    ...(user?.is_superuser
      ? [
          {
            title: "Admin",
            group: "Navigate",
            keywords: "users",
            icon: Users,
            run: () => navigate({ to: "/admin" }),
          },
        ]
      : []),
    {
      title: "User Settings",
      group: "Navigate",
      keywords: "profile account password",
      icon: Settings,
      run: () => navigate({ to: "/settings" }),
    },
    {
      title: "Light theme",
      group: "Theme",
      keywords: "appearance",
      icon: Sun,
      run: () => setTheme("light"),
    },
    {
      title: "Dark theme",
      group: "Theme",
      keywords: "appearance",
      icon: Moon,
      run: () => setTheme("dark"),
    },
    {
      title: "System theme",
      group: "Theme",
      keywords: "appearance",
      icon: Monitor,
      run: () => setTheme("system"),
    },
    {
      title: "Log out",
      group: "Account",
      icon: LogOut,
      run: () => logout(),
    },
  ]

  // ken: linear filter over a few dozen commands; rank or index only when measured slow.
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = commands.filter((c) => {
    const haystack = `${c.title} ${c.group} ${c.keywords ?? ""}`.toLowerCase()
    return terms.every((t) => haystack.includes(t))
  })

  const run = (cmd: Command | undefined) => {
    if (!cmd) return
    onDone()
    cmd.run()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = matches.length
    if (e.key === "ArrowDown" && n > 0) {
      e.preventDefault()
      setActive((i) => (i + 1) % n)
    } else if (e.key === "ArrowUp" && n > 0) {
      e.preventDefault()
      setActive((i) => (i - 1 + n) % n)
    } else if (e.key === "Enter") {
      e.preventDefault()
      run(matches[active])
    }
  }

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [active])

  return (
    <>
      <input
        autoFocus
        aria-label="Search commands"
        placeholder="Type a command or search..."
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground"
      />
      <ul
        ref={listRef}
        role="listbox"
        className="max-h-80 overflow-y-auto p-2"
      >
        {matches.length === 0 && (
          <li className="px-2 py-6 text-center text-sm text-muted-foreground">
            No matching commands
          </li>
        )}
        {matches.map((cmd, i) => (
          <li
            key={cmd.title}
            role="option"
            aria-selected={i === active}
            onMouseEnter={() => setActive(i)}
            onClick={() => run(cmd)}
            className={`flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm ${
              i === active ? "bg-accent text-accent-foreground" : ""
            }`}
          >
            <cmd.icon className="size-4 text-muted-foreground" />
            <span className="flex-1">{cmd.title}</span>
            <span className="text-xs text-muted-foreground">{cmd.group}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

export default CommandPalette
