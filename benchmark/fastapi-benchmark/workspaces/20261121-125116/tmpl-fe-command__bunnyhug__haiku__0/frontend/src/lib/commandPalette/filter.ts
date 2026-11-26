import type { Command } from "./types"

// Scores are ordered by match quality; 0 means "no match".
const SCORE_PREFIX = 100
const SCORE_SUBSTRING = 75
const SCORE_METADATA = 50
const SCORE_SUBSEQUENCE = 10

const normalize = (text: string) => text.trim().toLowerCase()

const tokenize = (query: string) =>
  normalize(query).split(/\s+/).filter((term) => term.length > 0)

// True when every character of `term` appears in `text` in order.
export const isSubsequence = (term: string, text: string): boolean => {
  let index = 0
  for (const char of text) {
    if (char === term[index]) index++
    if (index === term.length) return true
  }
  return term.length === 0
}

// Scores a single term against a single command. Returns 0 if it does not match.
export const scoreTerm = (term: string, command: Command): number => {
  const title = command.title.toLowerCase()
  if (title.startsWith(term)) return SCORE_PREFIX
  if (title.includes(term)) return SCORE_SUBSTRING

  const metadata = [command.group ?? "", ...(command.keywords ?? [])]
    .map(normalize)
    .filter((text) => text.length > 0)
  if (metadata.some((text) => text.includes(term))) return SCORE_METADATA

  if (isSubsequence(term, title)) return SCORE_SUBSEQUENCE
  return 0
}

// Every whitespace-separated term must match; term scores are summed.
export const scoreCommand = (query: string, command: Command): number => {
  const terms = tokenize(query)
  if (terms.length === 0) return 1

  let total = 0
  for (const term of terms) {
    const score = scoreTerm(term, command)
    if (score === 0) return 0
    total += score
  }
  return total
}

// Returns matching commands, best match first. Ties keep their original order.
export const filterCommands = (
  commands: readonly Command[],
  query: string,
): Command[] =>
  commands
    .map((command) => ({ command, score: scoreCommand(query, command) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ command }) => command)
