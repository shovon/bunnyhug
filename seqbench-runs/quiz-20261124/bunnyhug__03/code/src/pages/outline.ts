// Rules of the outline: where each block sits among the others. Pure: no DOM, no Node, no I/O.
// A page's items are kept in outline order: each item is followed by all of its descendants, and the children of an
// item sit in the order they are listed. So the subtree of any item is one run of items, the next block at the same
// level is the next sibling, and a parent always comes before its children.
import { copyOf, type BlockId, type Item } from './rules.ts'

export type OutlineItem = Item & { readonly depth: number }

export function indexOfItem(items: readonly Item[], id: BlockId): number {
  return items.findIndex((item) => item.id === id)
}

// The position just after the subtree of the item at index: the item and its descendants are index .. end - 1.
export function subtreeEnd(items: readonly Item[], index: number): number {
  const first = items[index]
  if (first === undefined) return index
  const inside = new Set<BlockId>([first.id])
  let end = index + 1
  let next = items[end]
  while (next !== undefined && next.parent !== null && inside.has(next.parent)) {
    inside.add(next.id)
    end += 1
    next = items[end]
  }
  return end
}

// Each item with its depth: 0 at the top level, 1 for a child, and so on.
export function depthsOf(items: readonly Item[]): OutlineItem[] {
  const depths = new Map<BlockId, number>()
  return items.map((item) => {
    const depth = item.parent === null ? 0 : (depths.get(item.parent) ?? -1) + 1
    depths.set(item.id, depth)
    return { ...item, depth }
  })
}

export function childrenOf<T extends Item>(items: readonly T[], parent: BlockId | null): T[] {
  return items.filter((item) => item.parent === parent)
}

export function hasChildren(items: readonly Item[], id: BlockId): boolean {
  return items.some((item) => item.parent === id)
}

// The position of the block just above the item at index that shares its parent, or -1 when there is none.
function previousSiblingIndex(items: readonly Item[], index: number): number {
  const self = items[index]
  if (self === undefined) return -1
  for (let position = index - 1; position >= 0; position -= 1) {
    const other = items[position]
    if (other !== undefined && other.parent === self.parent) return position
  }
  return -1
}

// A block can be indented when there is a block just above it at its level, to become its last child.
export function canIndent(items: readonly Item[], id: BlockId): boolean {
  return indentItems(items, id) !== null
}

// A block can be outdented when it is not at the top level.
export function canOutdent(items: readonly Item[], id: BlockId): boolean {
  return outdentItems(items, id) !== null
}

// The items once the block is indented: it becomes the last child of the block just above it at its level.
// Its children go with it. Nothing else moves, because it already follows that block's children.
// Null when there is no block above it at its level.
export function indentItems(items: readonly Item[], id: BlockId): Item[] | null {
  const index = indexOfItem(items, id)
  const sibling = items[previousSiblingIndex(items, index)]
  if (index === -1 || sibling === undefined) return null
  return items.map((item) => (item.id === id ? { ...item, parent: sibling.id } : item))
}

// The items once the block is outdented: it moves out one level, to sit right after its former parent's children,
// so the other children of that parent stay where they are. Its own children go with it.
// Null at the top level.
export function outdentItems(items: readonly Item[], id: BlockId): Item[] | null {
  const index = indexOfItem(items, id)
  const item = items[index]
  if (item === undefined || item.parent === null) return null
  const parentIndex = indexOfItem(items, item.parent)
  const up = items[parentIndex]
  if (up === undefined) return null
  const end = subtreeEnd(items, index)
  const run = items.slice(index, end).map((member, position): Item => (position === 0 ? { ...member, parent: up.parent } : member))
  const rest = [...items.slice(0, index), ...items.slice(end)]
  const at = subtreeEnd(rest, parentIndex)
  return [...rest.slice(0, at), ...run, ...rest.slice(at)]
}

// The items once a new item is added: last on the page, or last child of its parent. Null when the parent is not on the page.
export function addItem(items: readonly Item[], item: Item): Item[] | null {
  if (item.parent === null) return [...items, item]
  const parentIndex = indexOfItem(items, item.parent)
  if (parentIndex === -1) return null
  const at = subtreeEnd(items, parentIndex)
  return [...items.slice(0, at), item, ...items.slice(at)]
}

// The items once the subtree of the block is moved to position index, with the block under parent.
// Used to revert an indent or an outdent. Null when the block is not on the page.
export function moveSubtree(items: readonly Item[], id: BlockId, parent: BlockId | null, index: number): Item[] | null {
  const at = indexOfItem(items, id)
  if (at === -1) return null
  const end = subtreeEnd(items, at)
  const run = items.slice(at, end).map((member, position): Item => (position === 0 ? { ...member, parent } : member))
  const rest = [...items.slice(0, at), ...items.slice(end)]
  return [...rest.slice(0, index), ...run, ...rest.slice(index)]
}

// How many blocks a duplicate of the block with this id makes: the block and everything under it. Zero when it is not on the page.
export function subtreeSize(items: readonly Item[], id: BlockId): number {
  const index = indexOfItem(items, id)
  return index === -1 ? 0 : subtreeEnd(items, index) - index
}

// The items once the subtree of the block is copied, the copy sitting right after the subtree. The copies take the ids
// given, in outline order, so the first id is the copy of the block itself. Each copy keeps the arrangement: a copy of a
// child sits under the copy of its parent, and the copy of the block sits under the block's own parent.
// Null when the block is not on the page, or fewer ids are given than the subtree has blocks.
export function duplicateItems(
  items: readonly Item[],
  id: BlockId,
  ids: readonly BlockId[],
): { items: Item[]; copy: BlockId } | null {
  const index = indexOfItem(items, id)
  const copy = ids[0]
  if (index === -1 || copy === undefined) return null
  const end = subtreeEnd(items, index)
  const run = items.slice(index, end)
  const copies: Item[] = []
  const copyIds = new Map<BlockId, BlockId>()
  for (const [position, member] of run.entries()) {
    const copyId = ids[position]
    if (copyId === undefined) return null
    const parent =
      position === 0 ? member.parent : member.parent === null ? null : (copyIds.get(member.parent) ?? null)
    copyIds.set(member.id, copyId)
    copies.push(copyOf(member, copyId, parent))
  }
  return { items: [...items.slice(0, end), ...copies, ...items.slice(end)], copy }
}

// Collapsing or expanding a block. Not a change to the collection: it is not recorded for undo.
export function setCollapsedById<T extends Item>(items: readonly T[], id: BlockId, collapsed: boolean): T[] {
  return items.map((item) => (item.id === id ? { ...item, collapsed } : item))
}
