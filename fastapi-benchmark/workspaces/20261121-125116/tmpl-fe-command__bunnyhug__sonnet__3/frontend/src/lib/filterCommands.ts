export type Searchable = {
  title: string
  keywords?: string[]
}

/** Lower is better; null means no match. Substring beats subsequence. */
export function score(query: string, text: string): number | null {
  const q = query.trim().toLowerCase()
  const t = text.toLowerCase()
  if (q === "") return 0

  const idx = t.indexOf(q)
  if (idx !== -1) return idx

  let from = 0
  for (const ch of q) {
    const found = t.indexOf(ch, from)
    if (found === -1) return null
    from = found + 1
  }
  return 1000 + t.length
}

/** Filters and ranks items by query; stable for equal scores. */
export function filterCommands<T extends Searchable>(
  items: T[],
  query: string,
): T[] {
  return items
    .map((item, order) => {
      const scores = [item.title, ...(item.keywords ?? [])]
        .map((text) => score(query, text))
        .filter((s): s is number => s !== null)
      return { item, order, best: scores.length ? Math.min(...scores) : null }
    })
    .filter((r): r is typeof r & { best: number } => r.best !== null)
    .sort((a, b) => a.best - b.best || a.order - b.order)
    .map((r) => r.item)
}
