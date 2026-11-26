// The rule for the text of a block, shared by the browser and the server, the command line and the library.
// The longest text a block may have, in characters (code points), after its surrounding whitespace is dropped.
export const MAX_BLOCK_TEXT = 500

// The text a block is stored with: `text` without its surrounding whitespace. Whitespace inside it is left alone.
// Null when that leaves nothing, or more than MAX_BLOCK_TEXT characters; such text is refused.
export function blockText(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '' || [...trimmed].length > MAX_BLOCK_TEXT) return null
  return trimmed
}
