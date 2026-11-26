/**
 * Generic, pure fuzzy filtering. Knows nothing about what is being searched.
 */

/** Score of `query` against `text`; null if no match. Higher is better. */
export function scoreMatch(query: string, text: string): number | null {
  const q = query.trim().toLowerCase()
  if (q === "") return 0
  const t = text.toLowerCase()

  const idx = t.indexOf(q)
  if (idx !== -1) {
    // Substring: prefer prefix and word-boundary hits.
    const boundary = idx === 0 || /\W/.test(t[idx - 1]) ? 50 : 0
    return 1000 + boundary - idx
  }

  // Subsequence match.
  let ti = 0
  let gaps = 0
  for (const ch of q) {
    const found = t.indexOf(ch, ti)
    if (found === -1) return null
    gaps += found - ti
    ti = found + 1
  }
  return 500 - gaps
}

/** Filters and sorts `items` by best score across `getTexts`. Stable for ties. */
export function rankItems<T>(
  items: readonly T[],
  query: string,
  getTexts: (item: T) => readonly string[],
): T[] {
  if (query.trim() === "") return [...items]

  return items
    .map((item, order) => {
      const scores = getTexts(item)
        .map((text) => scoreMatch(query, text))
        .filter((s): s is number => s !== null)
      return { item, order, score: scores.length ? Math.max(...scores) : null }
    })
    .filter((r): r is { item: T; order: number; score: number } => r.score !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((r) => r.item)
}
