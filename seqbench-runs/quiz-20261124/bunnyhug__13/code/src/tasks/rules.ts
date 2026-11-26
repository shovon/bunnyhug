// Rules for the tasks view. Pure: no I/O. The block model (what a task is) lives in pages/rules.ts.
import { sortedPageNames, type Block, type PageBlocks } from '../pages/rules.ts'

// The location hash that shows the tasks view.
export const TASKS_HASH = '#/tasks'

export function isTasksHash(hash: string): boolean {
  return hash === TASKS_HASH
}

// One task as the tasks view lists it: the block and the page it is on, under that page's shown name.
export interface TaskItem {
  page: string
  block: Block
}

// The tasks in the order the view lists them: page by page in the order Pages uses, and within a page in
// page order. Done tasks are left out when hideDone is set.
export function taskItems(pages: readonly PageBlocks[], hideDone: boolean): TaskItem[] {
  const blocksOf = new Map(pages.map((page) => [page.name, page.blocks] as const))
  return sortedPageNames([...blocksOf.keys()]).flatMap((page) =>
    (blocksOf.get(page) ?? [])
      .filter((block) => block.task && !(hideDone && block.done))
      .map((block) => ({ page, block })),
  )
}
