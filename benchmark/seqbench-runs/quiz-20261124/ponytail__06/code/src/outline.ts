// A page's blocks are kept in outline order: each block is followed by everything under it, so a block and its
// descendants are one run. A block's parent is the id of the block it sits under; absent means top level.
// Shared by the server side and the front end, so both agree on it.
export type Outlined = { id: string; parent?: string }

// Index just past the block at `at` and everything under it.
export function runEnd(blocks: Outlined[], at: number): number {
  const ids = new Set([blocks[at].id])
  let end = at + 1
  while (end < blocks.length && ids.has(blocks[end].parent ?? '')) ids.add(blocks[end++].id)
  return end
}

// Index of the block just above `at` at the same level, or -1. Every block with the same parent is a sibling.
export function siblingAbove(blocks: Outlined[], at: number): number {
  for (let i = at - 1; i >= 0; i--) if (blocks[i].parent === blocks[at].parent) return i
  return -1
}
