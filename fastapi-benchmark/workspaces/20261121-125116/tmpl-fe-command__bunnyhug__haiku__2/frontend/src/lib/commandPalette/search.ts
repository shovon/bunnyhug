/**
 * Pure, domain-free fuzzy search. No I/O, no React.
 */

export type Searchable = {
  title: string
  keywords?: readonly string[]
}

const SUBSTRING_BASE = 1000
const CONSECUTIVE_BONUS = 5
const WORD_START_BONUS = 3
const GAP_PENALTY = 1

/**
 * Scores how well `query` matches `text`. Higher is better; `null` means no match.
 * - An empty/whitespace query matches everything with score 0.
 * - A contiguous substring (case-insensitive) always outranks a scattered
 *   subsequence, and earlier substrings outrank later ones.
 * - Otherwise `query` must appear as an in-order subsequence of `text`;
 *   consecutive characters and matches at word starts score higher.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase()
  if (q === "") return 0

  const t = text.toLowerCase()

  const at = t.indexOf(q)
  if (at !== -1) return SUBSTRING_BASE - at

  let score = 0
  let cursor = 0
  let prevIndex = -2

  for (const ch of q) {
    const index = t.indexOf(ch, cursor)
    if (index === -1) return null

    if (index === prevIndex + 1) {
      score += CONSECUTIVE_BONUS
    } else {
      score -= GAP_PENALTY
    }
    if (index === 0 || /\W/.test(t[index - 1])) {
      score += WORD_START_BONUS
    }

    prevIndex = index
    cursor = index + 1
  }

  return score
}

/**
 * Best score of `query` across an item's title and keywords.
 * The title is preferred: a keyword match is discounted so that title
 * matches win ties.
 */
export function itemScore(query: string, item: Searchable): number | null {
  const titleScore = fuzzyScore(query, item.title)
  let best = titleScore

  for (const keyword of item.keywords ?? []) {
    const s = fuzzyScore(query, keyword)
    if (s === null) continue
    const discounted = s - 1
    if (best === null || discounted > best) best = discounted
  }

  return best
}

/**
 * Filters and ranks items by `query`. An empty query returns all items in
 * their original order. Otherwise, matches are returned best-first; ties keep
 * their original order (stable sort).
 */
export function filterByQuery<T extends Searchable>(
  items: readonly T[],
  query: string,
): T[] {
  if (query.trim() === "") return [...items]

  return items
    .map((item, index) => ({ item, index, score: itemScore(query, item) }))
    .filter((r): r is { item: T; index: number; score: number } => r.score !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.item)
}
