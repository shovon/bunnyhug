import type { Theme } from "@/components/theme-provider"

export type CommandAction =
  | { kind: "navigate"; to: "/" | "/items" | "/admin" | "/settings" }
  | { kind: "theme"; theme: Theme }

export type Command = {
  id: string
  title: string
  group: "Navigation" | "Theme"
  action: CommandAction
}

const baseCommands: Command[] = [
  { id: "go-dashboard", title: "Go to Dashboard", group: "Navigation", action: { kind: "navigate", to: "/" } },
  { id: "go-items", title: "Go to Items", group: "Navigation", action: { kind: "navigate", to: "/items" } },
  { id: "go-settings", title: "Go to User Settings", group: "Navigation", action: { kind: "navigate", to: "/settings" } },
  { id: "theme-light", title: "Switch to Light theme", group: "Theme", action: { kind: "theme", theme: "light" } },
  { id: "theme-dark", title: "Switch to Dark theme", group: "Theme", action: { kind: "theme", theme: "dark" } },
  { id: "theme-system", title: "Use System theme", group: "Theme", action: { kind: "theme", theme: "system" } },
]

const adminCommand: Command = {
  id: "go-admin",
  title: "Go to Admin",
  group: "Navigation",
  action: { kind: "navigate", to: "/admin" },
}

/** Rule: only superusers are offered the Admin command. */
export const availableCommands = (isSuperuser: boolean): Command[] =>
  isSuperuser ? [baseCommands[0], baseCommands[1], adminCommand, ...baseCommands.slice(2)] : baseCommands

/** Rule: case-insensitive match where every query word is a substring of the title. */
export const filterCommands = (commands: Command[], query: string): Command[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return commands.filter((c) => {
    const title = c.title.toLowerCase()
    return words.every((w) => title.includes(w))
  })
}

/** Rule: arrow-key movement wraps around; empty lists have no selection. */
export const moveSelection = (index: number, delta: 1 | -1, length: number): number =>
  length === 0 ? 0 : (index + delta + length) % length
