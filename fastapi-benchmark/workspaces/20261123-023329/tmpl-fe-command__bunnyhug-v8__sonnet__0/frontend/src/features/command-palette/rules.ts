export type Command = {
  id: string
  title: string
  run: () => void
}

/** Case-insensitive match: every whitespace-separated term must appear in the title. */
export function filterCommands(
  commands: readonly Command[],
  query: string,
): Command[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return commands.filter((c) => {
    const title = c.title.toLowerCase()
    return terms.every((t) => title.includes(t))
  })
}

/** Moves the highlighted index by delta, wrapping; 0 when the list is empty. */
export function moveIndex(index: number, delta: number, length: number) {
  return length === 0 ? 0 : (((index + delta) % length) + length) % length
}

/** Ctrl/Cmd+K toggles the palette. */
export function isPaletteShortcut(e: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
}) {
  return e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)
}
