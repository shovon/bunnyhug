// The collection in the layout it had before the database: one JSON file per page, named
// `<encodeURIComponent(name)>.json`. Read only to move the collection into notes.db. Node-only.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { outlineOrder, pageKey, parseStoredBlocks, trimPageName, type Block } from './rules.ts'

const EXT = '.json'
// The other files that layout kept in the collection directory: the undo history, which does not
// carry over, and the lock, which the database makes unnecessary.
export const LEGACY_OTHER_FILES = ['.history', '.lock']

export type LegacyCollection = {
  readonly pages: readonly { readonly name: string; readonly blocks: Block[] }[]
  // The page files that were read.
  readonly paths: string[]
}

// Every page in the directory, once each. Files whose names match under the page rules are one
// page: it is named as its first file is (trimmed), and its blocks are merged in file order.
export function readLegacyPages(dir: string): LegacyCollection {
  const files: { name: string; path: string; blocks: Block[] }[] = []
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(EXT)) continue
    const name = decodeName(file.slice(0, -EXT.length))
    if (name === undefined || encodeURIComponent(name) + EXT !== file) continue
    const path = join(dir, file)
    files.push({ name, path, blocks: parseStoredBlocks(name, JSON.parse(readFileSync(path, 'utf8'))) })
  }
  files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))

  const byKey = new Map<string, typeof files>()
  for (const file of files) {
    const key = pageKey(file.name)
    byKey.set(key, [...(byKey.get(key) ?? []), file])
  }
  const pages = [...byKey.values()].map(group => ({
    name: trimPageName(group[0]!.name),
    blocks: mergedBlocks(group.map(file => file.blocks)),
  }))
  return { pages, paths: files.map(file => file.path) }
}

// The blocks of a page's files, in file order, each id once, in outline order.
function mergedBlocks(lists: readonly (readonly Block[])[]): Block[] {
  const seen = new Set<string>()
  const blocks: Block[] = []
  for (const list of lists) {
    for (const block of list) {
      if (seen.has(block.id)) continue
      seen.add(block.id)
      blocks.push(block)
    }
  }
  return outlineOrder(blocks)
}

function decodeName(segment: string): string | undefined {
  try {
    return decodeURIComponent(segment)
  } catch {
    return undefined
  }
}
