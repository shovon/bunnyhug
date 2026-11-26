import type { LucideIcon } from "lucide-react"

/** A runnable entry in the command palette. Pure data plus a thunk. */
export interface Command {
  id: string
  title: string
  group?: string
  keywords?: readonly string[]
  shortcut?: string
  icon?: LucideIcon
  run: () => void
}

// Scores for how well a single query token matches a command.
// Higher is better; a token that matches nothing excludes the command.
const TITLE_PREFIX = 100
const TITLE_INCLUDES = 50
const TEXT_INCLUDES = 20
const TITLE_FUZZY = 10
const TEXT_FUZZY = 5

const normalize = (value: string): string => value.toLowerCase().trim()

/** Splits a query into lowercase, non-empty whitespace-separated tokens. */
export function tokenize(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean)
}

/** True when every character of `needle` appears in `haystack` in order. */
export function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0
  for (const ch of haystack) {
    if (i === needle.length) break
    if (ch === needle[i]) i++
  }
  return i === needle.length
}

/** Score for one token against one command, or null if it does not match. */
export function scoreToken(token: string, command: Command): number | null {
  const title = normalize(command.title)
  const text = normalize(
    [command.title, command.group ?? "", ...(command.keywords ?? [])].join(
      " ",
    ),
  )

  if (title.startsWith(token)) return TITLE_PREFIX
  if (title.includes(token)) return TITLE_INCLUDES
  if (text.includes(token)) return TEXT_INCLUDES
  if (isSubsequence(token, title)) return TITLE_FUZZY
  if (isSubsequence(token, text)) return TEXT_FUZZY
  return null
}

/**
 * Score for a command against all query tokens. Every token must match
 * (AND semantics); the command's score is the sum of its token scores.
 */
export function scoreCommand(
  tokens: readonly string[],
  command: Command,
): number | null {
  let total = 0
  for (const token of tokens) {
    const score = scoreToken(token, command)
    if (score === null) return null
    total += score
  }
  return total
}

/**
 * Filters and ranks commands for a query. An empty query returns every command
 * in its original order. Ties keep the original order (stable).
 */
export function filterCommands(
  commands: readonly Command[],
  query: string,
): Command[] {
  const tokens = tokenize(query)
  if (tokens.length === 0) return [...commands]

  const ranked: { command: Command; index: number; score: number }[] = []
  commands.forEach((command, index) => {
    const score = scoreCommand(tokens, command)
    if (score !== null) ranked.push({ command, index, score })
  })

  return ranked
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ command }) => command)
}
