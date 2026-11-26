export type KeyChord = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey">

// Cmd+K (macOS) or Ctrl+K (elsewhere) toggles the palette.
export const isPaletteShortcut = (event: KeyChord): boolean =>
  event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)
