// The outline of a page, as pure functions over its blocks. A block names its parent by id (parent, absent at the
// top level); the page's array is the outline read top to bottom: each block, then its children, recursively.
// Children keep the order they have in the array. Nothing here touches the disk.

type Outlined = { id: string; parent?: string; collapsed?: boolean }

type Node<T> = { block: T; kids: Node<T>[] }

// Where a block sits: the list its node is in, its index there, and the node whose children that list is
// (absent at the top level).
type Place<T> = { list: Node<T>[]; at: number; owner?: Node<T> }

// The top-level nodes. A block whose parent is not on the page is top level.
function treeOf<T extends Outlined>(blocks: T[]): Node<T>[] {
  const nodes = new Map<string, Node<T>>()
  for (const block of blocks) nodes.set(block.id, { block, kids: [] })
  const roots: Node<T>[] = []
  for (const block of blocks) {
    const node = nodes.get(block.id)!
    const up = block.parent === undefined ? undefined : nodes.get(block.parent)
    if (up) up.kids.push(node)
    else roots.push(node)
  }
  return roots
}

// The outline as an array, each block before its children. Every parent is set to its parent's id, or removed
// at the top level. Blocks are changed in place.
function flatten<T extends Outlined>(roots: Node<T>[]): T[] {
  const out: T[] = []
  const walk = (nodes: Node<T>[], up?: string) => {
    for (const { block, kids } of nodes) {
      if (up === undefined) delete block.parent
      else block.parent = up
      out.push(block)
      walk(kids, block.id)
    }
  }
  walk(roots)
  return out
}

function placeOf<T extends Outlined>(roots: Node<T>[], id: string): Place<T> | undefined {
  const walk = (list: Node<T>[], owner?: Node<T>): Place<T> | undefined => {
    for (let at = 0; at < list.length; at++) {
      if (list[at].block.id === id) return { list, at, owner }
      const found = walk(list[at].kids, list[at])
      if (found) return found
    }
    return undefined
  }
  return walk(roots)
}

// The blocks in outline order, with parents set to match.
export function order<T extends Outlined>(blocks: T[]): T[] {
  return flatten(treeOf(blocks))
}

// Each block's depth: 0 at the top level. Blocks must be in outline order, so parents come before children.
export function depths(blocks: Outlined[]): Map<string, number> {
  const depth = new Map<string, number>()
  for (const b of blocks) {
    const up = b.parent === undefined ? undefined : depth.get(b.parent)
    depth.set(b.id, up === undefined ? 0 : up + 1)
  }
  return depth
}

// Makes the block the last child of the sibling just above it; that child opens up to show it. Answers the
// blocks, or null when the block has no sibling above it.
export function indent<T extends Outlined>(blocks: T[], id: string): T[] | null {
  const roots = treeOf(blocks)
  const p = placeOf(roots, id)
  if (!p || p.at === 0) return null
  const [node] = p.list.splice(p.at, 1)
  const above = p.list[p.at - 1]
  above.kids.push(node)
  delete above.block.collapsed
  return flatten(roots)
}

// Moves the block out one level, to sit right after the block it was under. Its siblings stay where they are, and
// its own children come with it. Answers the blocks, or null when the block is already at the top level.
export function outdent<T extends Outlined>(blocks: T[], id: string): T[] | null {
  const roots = treeOf(blocks)
  const p = placeOf(roots, id)
  if (!p || !p.owner) return null
  const [node] = p.list.splice(p.at, 1)
  const owner = placeOf(roots, p.owner.block.id)!
  owner.list.splice(owner.at + 1, 0, node)
  return flatten(roots)
}

// Adds the block as the last child of the block named parent, which opens up to show it. Answers the blocks, or
// null when no block has that id.
export function addChild<T extends Outlined>(blocks: T[], parent: string, block: T): T[] | null {
  const roots = treeOf(blocks)
  const p = placeOf(roots, parent)
  if (!p) return null
  const node = p.list[p.at]
  node.kids.push({ block, kids: [] })
  delete node.block.collapsed
  return flatten(roots)
}

// Removes the block and everything under it. Answers the blocks.
export function removeTree<T extends Outlined>(blocks: T[], id: string): T[] {
  const roots = treeOf(blocks)
  const p = placeOf(roots, id)
  if (p) p.list.splice(p.at, 1)
  return flatten(roots)
}
