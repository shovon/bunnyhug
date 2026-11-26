// What a block's text may be, and the form it is stored in. The server, the library, the command line and the
// front end all use this one rule. Surrounding whitespace is dropped; the text left must not be blank and must
// not be longer than 500 characters (code points, so an emoji counts once).
export const MAX_TEXT = 500

// The text as it is stored, or the reason it is refused: { text } or { error }.
export function blockText(text: unknown): { text: string } | { error: string } {
  if (typeof text !== 'string') return { error: 'block text required' }
  const trimmed = text.trim()
  if (trimmed === '') return { error: 'block text required' }
  if (Array.from(trimmed).length > MAX_TEXT) return { error: `block text longer than ${MAX_TEXT} characters` }
  return { text: trimmed }
}
