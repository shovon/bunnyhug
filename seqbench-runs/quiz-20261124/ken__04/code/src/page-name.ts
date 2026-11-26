// Two page names are the same page when they are equal after trimming surrounding whitespace and
// ignoring case. The server, the command line and the front end all use this one rule.

export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// The name a page is stored and shown under: the held name it matches, else the name trimmed.
// ken: linear scan over held names; index by key when pages > 10k measured.
export function pageIn(held: Iterable<string>, name: string): string {
  const key = pageKey(name)
  for (const h of held) if (pageKey(h) === key) return h
  return name.trim()
}
