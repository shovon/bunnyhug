import type { LucideIcon } from "lucide-react"

export type Command = {
  id: string
  title: string
  group: string
  icon: LucideIcon
  keywords?: readonly string[]
  run: () => void
}

/**
 * Case-insensitive match: every whitespace-separated term in the query must
 * appear in the command's title, group or keywords. An empty query matches all.
 * Order of the input is preserved.
 */
export function filterCommands<C extends Omit<Command, "icon" | "run">>(
  commands: readonly C[],
  query: string,
): C[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return [...commands]
  return commands.filter((c) => {
    const haystack = [c.title, c.group, ...(c.keywords ?? [])]
      .join(" ")
      .toLowerCase()
    return terms.every((t) => haystack.includes(t))
  })
}

/** Moves a list cursor by `delta`, wrapping around. Returns 0 for an empty list. */
export function moveCursor(index: number, delta: number, length: number) {
  if (length === 0) return 0
  return (((index + delta) % length) + length) % length
}
