export type Command =
  | { kind: "navigate"; title: string; path: string }
  | { kind: "logout"; title: string }

export function availableCommands(isSuperuser: boolean): Command[] {
  const nav: Command[] = [
    { kind: "navigate", title: "Dashboard", path: "/" },
    { kind: "navigate", title: "Items", path: "/items" },
    { kind: "navigate", title: "User Settings", path: "/settings" },
  ]
  if (isSuperuser) nav.push({ kind: "navigate", title: "Admin", path: "/admin" })
  return [...nav, { kind: "logout", title: "Log Out" }]
}

/** Case-insensitive match: every query word must be a substring of the title. */
export function filterCommands(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return commands.filter((c) => {
    const title = c.title.toLowerCase()
    return words.every((w) => title.includes(w))
  })
}

/** Keep the highlighted index within [0, length). */
export function moveSelection(index: number, delta: number, length: number) {
  return length === 0 ? 0 : (index + delta + length) % length
}
