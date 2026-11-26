export interface Filterable {
  title: string
  group: string
  keywords?: string[]
}

/**
 * Score how well a command matches a query. Returns `null` when it does not
 * match. Every whitespace-separated token of the query must appear somewhere
 * in the title, group or keywords. Higher scores rank first.
 */
export function scoreCommand(command: Filterable, query: string): number | null {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return 0

  const title = command.title.toLowerCase()
  const haystack = [title, command.group, ...(command.keywords ?? [])]
    .join(" ")
    .toLowerCase()

  let score = 0
  for (const token of tokens) {
    if (title.startsWith(token)) score += 3
    else if (title.split(/\s+/).some((word) => word.startsWith(token)))
      score += 2
    else if (title.includes(token)) score += 1.5
    else if (haystack.includes(token)) score += 1
    else return null
  }
  return score
}

/**
 * Filter and rank commands by query. With an empty query the original order is
 * preserved. Ties keep their original relative order.
 */
export function filterCommands<T extends Filterable>(
  commands: T[],
  query: string,
): T[] {
  if (!query.trim()) return commands
  return commands
    .map((command, index) => ({
      command,
      index,
      score: scoreCommand(command, query),
    }))
    .filter(
      (entry): entry is { command: T; index: number; score: number } =>
        entry.score !== null,
    )
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.command)
}
