// The ports the pages slice depends on. Adapters: httpStore.ts (browser), sqliteStore.server.ts (server and command line).
import type { Block, BlockId, BlockText, PageName, TaskEntry } from './rules.ts'
import type { OutlineItem } from './outline.ts'
import type { UndoWhat } from './history.ts'

// Blocks addressed by position. Used by the positional routes (/api/pages/<name>/blocks/<index>).
export interface PageStore {
  // Pages with at least one block, sorted alphabetically.
  listPages(): Promise<PageName[]>
  // Blocks of a page in the order they were added; empty for an unknown page.
  readBlocks(page: PageName): Promise<BlockText[]>
  // Appends a block and resolves with the page's blocks after the append.
  appendBlock(page: PageName, text: BlockText): Promise<BlockText[]>
  // Replaces the block at a position and resolves with the page's blocks after the change.
  replaceBlock(page: PageName, index: number, text: BlockText): Promise<BlockText[]>
  // Removes the block at a position and resolves with the page's blocks after the change.
  removeBlock(page: PageName, index: number): Promise<BlockText[]>
}

// Blocks addressed by id. An id is issued when a block is added and is never reused.
export interface BlockStore {
  // Pages with at least one block, sorted alphabetically.
  listPages(): Promise<PageName[]>
  // The name a page is shown under: the spelling it was first given. A page not yet in the collection is named as given.
  nameOf(page: PageName): Promise<PageName>
  // Blocks of a page in outline order (top to bottom, a block's children after it); empty for an unknown page.
  listBlocks(page: PageName): Promise<Block[]>
  // The same blocks with where they sit in the outline: their parent, whether their children are hidden, and their depth.
  listOutline(page: PageName): Promise<OutlineItem[]>
  // Adds a block and resolves with the page's blocks after the add. Without a parent it is added last on the page;
  // with one, it is the last child of that block. A parent that is not on the page adds nothing.
  addBlock(page: PageName, text: BlockText, parent?: BlockId | null): Promise<Block[]>
  // Changes a block's text, keeping its id. An unknown id changes nothing.
  editBlock(page: PageName, id: BlockId, text: BlockText): Promise<Block[]>
  // Removes a block and everything under it. An unknown id changes nothing.
  deleteBlock(page: PageName, id: BlockId): Promise<Block[]>
  // Makes a block a task or an ordinary block; an ordinary block is not done. An unknown id changes nothing.
  setTask(page: PageName, id: BlockId, task: boolean): Promise<Block[]>
  // Marks a task done or not done. A block that is not a task changes nothing.
  setDone(page: PageName, id: BlockId, done: boolean): Promise<Block[]>
  // Makes a block the last child of the block just above it at its level, with its children. Nothing when there is none.
  indent(page: PageName, id: BlockId): Promise<Block[]>
  // Moves a block, with its children, out one level, to sit after its former parent's children. Nothing at the top level.
  outdent(page: PageName, id: BlockId): Promise<Block[]>
  // Adds a copy of a block, with a copy of everything under it in the same arrangement, right after it. One change.
  // Resolves with the copy's id; null, and nothing changed, when the block is not on the page.
  duplicate(page: PageName, id: BlockId): Promise<BlockId | null>
  // Hides a block's children, or shows them again. Not a change: it is not undone.
  setCollapsed(page: PageName, id: BlockId, collapsed: boolean): Promise<Block[]>
  // Every task in the collection, page by page in navigation order, and within a page in outline order.
  listTasks(): Promise<TaskEntry[]>
  // What the next undo reverts, or null when there is nothing to undo.
  nextUndo(): Promise<UndoWhat | null>
  // Reverts the most recent change and resolves with what it was; null, and nothing changed, when there is nothing to undo.
  undo(): Promise<UndoWhat | null>
}
