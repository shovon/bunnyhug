// Page names. Two names are the same page when they are equal after trimming surrounding whitespace
// and ignoring case. A page is stored and shown under its trimmed name, in the spelling it was first
// given. Used by store.ts (the server and the command line) and by the front end, so it stays
// free of Node and DOM imports.

// The key that decides which page a name refers to.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// The page a name refers to among the stored page names, or undefined if there is no such page.
export function findPage(pages: string[], name: string): string | undefined {
  const key = pageKey(name)
  return pages.find(page => pageKey(page) === key)
}
