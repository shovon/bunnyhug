export type Searchable = {
  title: string
  keywords?: string[]
}

/**
 * Score a single item against a query. Higher is better; 0 means no match.
 * Every whitespace-separated query term must match somewhere.
 */
function score(item: Searchable, terms: string[]): number {
  const title = item.title.toLowerCase()
  const keywords = (item.keywords ?? []).map((k) => k.toLowerCase())
  let total = 0
  for (const term of terms) {
    const at = title.indexOf(term)
    if (at === 0) total += 4
    else if (at > 0 && title[at - 1] === " ") total += 3
    else if (at > 0) total += 2
    else if (keywords.some((k) => k.includes(term))) total += 1
    else return 0
  }
  return total
}

/** Filters and ranks items by query; stable for equal scores. Empty query keeps order. */
export function searchCommands<T extends Searchable>(
  items: readonly T[],
  query: string,
): T[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return [...items]
  return items
    .map((item, index) => ({ item, index, s: score(item, terms) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .map((r) => r.item)
}
