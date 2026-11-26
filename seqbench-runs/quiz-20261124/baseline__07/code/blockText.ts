// Block text. Surrounding whitespace is dropped, and what is left must be non-blank and at most 500 characters
// long (characters are counted as code points, so an emoji counts as one). Used by store.ts (the server, the command
// line and the library), lib.ts, notes.ts, server.ts and the front end, so it stays free of Node and DOM imports.
// Blocks stored before this rule are not changed.

export const MAX_BLOCK_TEXT = 500

// The text a block is stored with, or undefined if it is blank or too long once its surrounding whitespace is dropped.
export function cleanBlockText(text: string): string | undefined {
  const trimmed = text.trim()
  if (trimmed === '' || [...trimmed].length > MAX_BLOCK_TEXT) return undefined
  return trimmed
}
