import type { LucideIcon } from "lucide-react"

export type Command = {
  id: string
  title: string
  group: string
  keywords?: string[]
  icon?: LucideIcon
  run: () => void
}

// Rule: a command matches when every whitespace-separated token of the query
// is a substring of its title, group or keywords (case-insensitive). Results
// whose title starts with the first token rank first, then title contains it,
// then other matches; ties keep the original command order.
export function filterCommands(commands: Command[], query: string): Command[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return commands

  const [first] = tokens
  return commands
    .flatMap((command, index) => {
      const haystack = [command.title, command.group, ...(command.keywords ?? [])]
        .join(" ")
        .toLowerCase()
      if (!tokens.every((token) => haystack.includes(token))) return []

      const title = command.title.toLowerCase()
      const rank = title.startsWith(first) ? 0 : title.includes(first) ? 1 : 2
      return [{ command, index, rank }]
    })
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ command }) => command)
}
