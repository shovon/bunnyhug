import type { LucideIcon } from "lucide-react"

export interface PaletteCommand {
  id: string
  title: string
  group: string
  keywords?: string[]
  icon?: LucideIcon
  run: () => void
}

/**
 * Returns the commands matching every whitespace-separated token in `query`.
 * Matching is case-insensitive and checks title, group and keywords.
 * Commands whose title starts with the first token are ranked first; otherwise
 * the original order is kept.
 */
export function filterCommands(
  commands: PaletteCommand[],
  query: string,
): PaletteCommand[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)

  if (tokens.length === 0) return commands

  const [firstToken] = tokens

  return commands
    .filter((command) => {
      const haystack = [command.title, command.group, ...(command.keywords ?? [])]
        .join(" ")
        .toLowerCase()

      return tokens.every((token) => haystack.includes(token))
    })
    .sort((a, b) => {
      const rank = (command: PaletteCommand) =>
        command.title.toLowerCase().startsWith(firstToken) ? 0 : 1

      return rank(a) - rank(b)
    })
}
