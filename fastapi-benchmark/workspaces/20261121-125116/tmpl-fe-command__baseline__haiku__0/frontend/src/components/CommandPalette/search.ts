import type { LucideIcon } from "lucide-react"

export interface Command {
  id: string
  title: string
  group: string
  icon?: LucideIcon
  /** Extra terms that should match the command (synonyms, abbreviations). */
  keywords?: string[]
  perform: () => void
}

// Scores for how well a single query token matches a piece of text.
const SCORE = {
  exact: 100,
  prefix: 80,
  wordPrefix: 60,
  substring: 40,
  subsequence: 10,
} as const

// Secondary fields (group, keywords) count for less than the title.
const SECONDARY_WEIGHT = 0.5

const isSubsequence = (needle: string, haystack: string): boolean => {
  let i = 0
  for (const char of haystack) {
    if (char === needle[i]) i++
    if (i === needle.length) return true
  }
  return needle.length === 0
}

/** Returns 0 when the token does not match the text, otherwise a positive score. */
const matchToken = (text: string, token: string): number => {
  const value = text.toLowerCase()
  if (value === token) return SCORE.exact
  if (value.startsWith(token)) return SCORE.prefix
  if (value.split(/[\s/_-]+/).some((word) => word.startsWith(token))) {
    return SCORE.wordPrefix
  }
  if (value.includes(token)) return SCORE.substring
  if (isSubsequence(token, value)) return SCORE.subsequence
  return 0
}

/** Every query token must match somewhere on the command, or it scores 0. */
const scoreCommand = (command: Command, tokens: string[]): number => {
  let total = 0
  for (const token of tokens) {
    const best = Math.max(
      matchToken(command.title, token),
      matchToken(command.group, token) * SECONDARY_WEIGHT,
      ...(command.keywords ?? []).map(
        (keyword) => matchToken(keyword, token) * SECONDARY_WEIGHT,
      ),
    )
    if (best === 0) return 0
    total += best
  }
  return total
}

/**
 * Filters and ranks commands for a query. An empty query returns every
 * command in its original order. Ties keep their original order.
 */
export const filterCommands = (
  commands: Command[],
  query: string,
): Command[] => {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return commands

  return commands
    .map((command, index) => ({
      command,
      index,
      score: scoreCommand(command, tokens),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.command)
}
