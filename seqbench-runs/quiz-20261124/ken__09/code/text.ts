// The rule for a block's text, shared by the server, the command line, the library and the browser.
// Surrounding whitespace is dropped; what is left must be 1 to 500 characters (code points), else the text is refused.
export const TEXT_REFUSED = 'need non-blank text of at most 500 characters'

export function cleanText(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined
  const trimmed = text.trim()
  return trimmed !== '' && [...trimmed].length <= 500 ? trimmed : undefined
}
