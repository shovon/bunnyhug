// The outline of a page. A block with a `parent` sits under the block with that id; a block without one is at the
// top level. Blocks under the same parent keep their stored order. Outline order is each block followed by its
// children, recursively. Used by store.ts (the server and the command line) and by the front end, so it stays
// free of Node and DOM imports.

export type OutlineNode = { id: string; parent?: string }

// The blocks under each parent, in stored order. The top level is keyed by undefined.
export function childrenOf<T extends OutlineNode>(blocks: T[]): Map<string | undefined, T[]> {
  const kids = new Map<string | undefined, T[]>()
  for (const block of blocks) {
    const list = kids.get(block.parent)
    if (list) list.push(block)
    else kids.set(block.parent, [block])
  }
  return kids
}

// Every block in outline order, each with its depth: 0 at the top level, 1 under one of those, and so on.
export function outlineOf<T extends OutlineNode>(blocks: T[]): { block: T; depth: number }[] {
  const kids = childrenOf(blocks)
  const out: { block: T; depth: number }[] = []
  const visit = (parent: string | undefined, depth: number) => {
    for (const block of kids.get(parent) ?? []) {
      out.push({ block, depth })
      visit(block.id, depth + 1)
    }
  }
  visit(undefined, 0)
  return out
}
