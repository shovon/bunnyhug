// A block's text as it is kept: surrounding whitespace dropped, at most 500 characters (code points) after that.
// Shared by the server side and the front end, so both agree on it. Undefined when the text is not a block.
export const MAX_BLOCK_TEXT = 500
export function blockText(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined
  const t = text.trim()
  return t !== '' && [...t].length <= MAX_BLOCK_TEXT ? t : undefined
}
