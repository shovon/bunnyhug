export type Searchable = {
  title: string
  keywords?: string[]
}

/**
 * Scores how well `query` matches `target` (higher is better, 0 = no match).
 * Prefix > word-start > substring > in-order subsequence.
 */
export function scoreMatch(query: string, target: string): number {
  const q = query.trim().toLowerCase()
  const t = target.toLowerCase()
  if (q === "") return 1
  if (t.startsWith(q)) return 4
  if (t.split(/[\s\-_/]+/).some((word) => word.startsWith(q))) return 3
  if (t.includes(q)) return 2

  let from = 0
  for (const ch of q) {
    const at = t.indexOf(ch, from)
    if (at === -1) return 0
    from = at + 1
  }
  return 1
}

/** Filters and ranks items by query; stable for equal scores. */
export function filterCommands<T extends Searchable>(
  items: readonly T[],
  query: string,
): T[] {
  return items
    .map((item, index) => ({
      item,
      index,
      score: Math.max(
        scoreMatch(query, item.title),
        ...(item.keywords ?? []).map((k) => scoreMatch(query, k) - 0.5),
      ),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.item)
}
