import type { LucideIcon } from "lucide-react"

export type Command = {
  id: string
  group: string
  title: string
  keywords?: readonly string[]
  icon: LucideIcon
  run: () => void
}

type Searchable = { title: string; keywords?: readonly string[] }

const normalize = (s: string) => s.toLowerCase().trim()

/**
 * Rank of a command for a query, or null if it doesn't match.
 * Every whitespace-separated term must appear in the title or keywords.
 * Lower is better: 0 title prefix, 1 title contains, 2 keywords only.
 */
export function matchRank(command: Searchable, query: string): number | null {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return 0
  const title = normalize(command.title)
  const haystack = [title, ...(command.keywords ?? []).map(normalize)].join(
    " ",
  )
  if (!terms.every((t) => haystack.includes(t))) return null
  if (title.startsWith(terms[0])) return 0
  if (terms.every((t) => title.includes(t))) return 1
  return 2
}

/** Matching commands, best first; ties keep their original order. */
export function filterCommands<C extends Searchable>(
  commands: readonly C[],
  query: string,
): C[] {
  return commands
    .map((command, index) => ({ command, index, rank: matchRank(command, query) }))
    .filter((r): r is typeof r & { rank: number } => r.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((r) => r.command)
}

/** Move a highlighted index by delta, wrapping around a list of `length`. */
export function moveIndex(current: number, delta: number, length: number) {
  if (length === 0) return 0
  return (((current + delta) % length) + length) % length
}
