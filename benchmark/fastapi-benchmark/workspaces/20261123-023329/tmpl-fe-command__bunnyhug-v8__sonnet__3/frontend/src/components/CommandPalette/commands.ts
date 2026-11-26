export type Command = {
  id: string
  title: string
  keywords?: string[]
  run: () => void
}

/** Rule: a command matches when every query word is a substring of its title or keywords. */
export function filterCommands(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return commands
  return commands.filter((c) => {
    const haystack = [c.title, ...(c.keywords ?? [])].join(" ").toLowerCase()
    return words.every((w) => haystack.includes(w))
  })
}

/** Rule: keyboard shortcut that toggles the palette (Cmd/Ctrl+K). */
export function isPaletteShortcut(e: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
}): boolean {
  return e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)
}

/** Rule: arrow navigation wraps within the result list. */
export function moveIndex(index: number, delta: 1 | -1, length: number): number {
  return length === 0 ? 0 : (index + delta + length) % length
}
