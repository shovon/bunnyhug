// Pure domain model for a searchable command list. No I/O, no React.

export type Command = {
  id: string
  title: string
  group: string
  keywords?: readonly string[]
  run: () => void
}

const normalize = (value: string) => value.toLowerCase().trim()

// Every whitespace-separated token of the query must appear somewhere in the
// command's title, group, or keywords. Ranking: title starts with the whole
// query (3) > title contains the whole query (2) > token match only (1).
// Ties keep their original order (Array.prototype.sort is stable).
export function scoreCommand(command: Command, query: string): number | null {
  const q = normalize(query)
  if (q === "") return 0

  const tokens = q.split(/\s+/)
  const title = normalize(command.title)
  const haystack = [
    title,
    normalize(command.group),
    ...(command.keywords ?? []).map(normalize),
  ].join(" ")

  if (!tokens.every((token) => haystack.includes(token))) return null
  if (title.startsWith(q)) return 3
  if (title.includes(q)) return 2
  return 1
}

export function filterCommands(
  commands: readonly Command[],
  query: string,
): Command[] {
  if (normalize(query) === "") return [...commands]

  return commands
    .flatMap((command) => {
      const score = scoreCommand(command, query)
      return score === null ? [] : [{ command, score }]
    })
    .sort((a, b) => b.score - a.score)
    .map(({ command }) => command)
}
