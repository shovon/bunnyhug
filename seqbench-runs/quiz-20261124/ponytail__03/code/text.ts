// What a block's text may be, shared by the browser and the server: surrounding whitespace dropped, then 500 characters at most.
// Returns null for text that is blank or too long, and the change is refused. Blocks stored before this rule are left as they are.
export function cleanText(text: string): string | null {
  const t = text.trim()
  if (!t || [...t].length > 500) return null
  return t
}
