export interface Command {
  id: string
  title: string
  group: string
  keywords: readonly string[]
  run: () => void
}

/**
 * Splits a query into lowercase terms. Every term must match for a command
 * to be shown, so "go items" matches "Go to Items" but not "Go to Admin".
 */
export function parseQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term.length > 0)
}

function score(command: Command, terms: readonly string[]): number {
  const title = command.title.toLowerCase()
  const haystack = [title, command.group.toLowerCase(), ...command.keywords]
    .map((s) => s.toLowerCase())

  if (!terms.every((term) => haystack.some((s) => s.includes(term)))) {
    return -1
  }
  if (terms.every((term) => title.startsWith(term))) return 3
  if (terms.every((term) => title.includes(term))) return 2
  return 1
}

/**
 * Returns the commands matching the query, best matches first.
 * An empty query returns every command in its original order.
 * The sort is stable, so ties keep the registry order.
 */
export function filterCommands(
  commands: readonly Command[],
  query: string,
): Command[] {
  const terms = parseQuery(query)
  if (terms.length === 0) return [...commands]

  return commands
    .map((command) => ({ command, score: score(command, terms) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ command }) => command)
}

/**
 * Moves the highlighted index by `delta`, wrapping at both ends.
 * Returns 0 when there is nothing to highlight.
 */
export function moveIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0
  return (((current + delta) % length) + length) % length
}
