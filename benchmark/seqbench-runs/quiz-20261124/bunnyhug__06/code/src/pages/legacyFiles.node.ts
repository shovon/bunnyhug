// Reads a collection written as files, from before the collection moved into notes.db: one `<encoded name>.json`
// per page, holding { blocks }, and the undo history in `.history`. Read once, when the database first opens the
// collection. The undo history is not carried over.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergePages, type Block, type Page } from './rules.ts'

const HISTORY_FILE = '.history'

// Parses a block at the boundary. Pages written before block ids existed hold plain strings; their ids come
// from the page's file name and position.
// Blocks written before tasks existed have no `task` or `done`, which read as false. Blocks written before
// outlines existed have no `parent` or `collapsed`, which read as top level and expanded.
function blockFrom(item: unknown, name: string, index: number): Block {
  if (typeof item === 'string') {
    return { id: `legacy:${name}:${index}`, text: item, task: false, done: false, parent: null, collapsed: false }
  }
  if (
    typeof item === 'object' &&
    item !== null &&
    'id' in item &&
    'text' in item &&
    typeof item.id === 'string' &&
    typeof item.text === 'string'
  ) {
    const task = 'task' in item && item.task === true
    const done = task && 'done' in item && item.done === true
    const parent = 'parent' in item && typeof item.parent === 'string' ? item.parent : null
    const collapsed = 'collapsed' in item && item.collapsed === true
    return { id: item.id, text: item.text, task, done, parent, collapsed }
  }
  throw new Error(`page "${name}" has a malformed block at ${index}`)
}

// Parses a page file at the boundary. A block whose parent is not an earlier block is read as a top-level block.
function blocksOf(raw: unknown, name: string): Block[] {
  const list = typeof raw === 'object' && raw !== null && 'blocks' in raw ? raw.blocks : undefined
  if (!Array.isArray(list)) throw new Error(`page "${name}" has no blocks list`)
  const earlier = new Set<string>()
  return list.map((item: unknown, index: number): Block => {
    const block = blockFrom(item, name, index)
    const parent = block.parent !== null && earlier.has(block.parent) ? block.parent : null
    earlier.add(block.id)
    return { ...block, parent }
  })
}

export type LegacyCollection = {
  // The pages, merged as the file store merged them: one per page, named by the first spelling in file-name order.
  pages: Page[]
  // Every file the collection was read from, to be removed once it is in the database.
  files: string[]
}

export function readLegacyCollection(dir: string): LegacyCollection {
  const pageFiles = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
  const pages = pageFiles.map((file): Page => {
    const name = decodeURIComponent(file.slice(0, -'.json'.length))
    return { name, blocks: blocksOf(JSON.parse(readFileSync(join(dir, file), 'utf8')), name) }
  })
  const history = existsSync(join(dir, HISTORY_FILE)) ? [HISTORY_FILE] : []
  return { pages: mergePages(pages), files: [...pageFiles, ...history] }
}
