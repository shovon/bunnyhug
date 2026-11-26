import type { LucideIcon } from "lucide-react"

export type Command = {
  id: string
  title: string
  group: string
  keywords?: string[]
  icon: LucideIcon
  perform: () => void
}

/**
 * Filters commands by a free-text query.
 *
 * Every whitespace-separated term must appear (case-insensitive) somewhere in
 * the command's title, group or keywords. Matches at the start of the title
 * rank above matches inside it. With an empty query, all commands are returned
 * in their original order.
 */
export function filterCommands(commands: Command[], query: string): Command[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return commands

  return commands
    .flatMap((command) => {
      const title = command.title.toLowerCase()
      const haystack = [command.title, command.group, ...(command.keywords ?? [])]
        .join(" ")
        .toLowerCase()

      if (!terms.every((term) => haystack.includes(term))) return []

      const score = terms.reduce((total, term) => {
        if (title.startsWith(term)) return total + 2
        if (title.includes(term)) return total + 1
        return total
      }, 0)

      return [{ command, score }]
    })
    .sort((a, b) => b.score - a.score)
    .map(({ command }) => command)
}
