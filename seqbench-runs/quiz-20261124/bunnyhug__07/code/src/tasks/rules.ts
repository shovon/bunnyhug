// The tasks slice's rules: pure functions over plain data. No I/O, no DOM, no Node.
// The server, the browser and the tests all call these; nothing re-implements them.
import { navPages, outline, type Page } from '../pages/rules.ts'

export const TASKS_HREF = '#/tasks'

// A task as the tasks view shows it: the page it is on, its block id, its text and whether it is done.
export type TaskItem = { page: string; id: string; text: string; done: boolean }

// The rule "the tasks are the task blocks of the pages, page by page in Pages' order, and in outline order within a page.
// Tasks under a collapsed block are still tasks".
export function taskItems(pages: readonly Page[]): TaskItem[] {
  return navPages(pages).flatMap((page) =>
    outline(page.blocks)
      .filter((block) => block.task)
      .map((block) => ({ page: page.name, id: block.id, text: block.text, done: block.done })),
  )
}

// The rule "Hide done leaves out the tasks that are done".
export function visibleTasks(tasks: readonly TaskItem[], hideDone: boolean): TaskItem[] {
  return hideDone ? tasks.filter((task) => !task.done) : [...tasks]
}

// The rule "the address picks the tasks view with exactly #/tasks".
export function isTasksHash(hash: string): boolean {
  return hash === TASKS_HREF
}

// Parse at the boundary: the tasks response is { tasks: { page, id, text, done }[] }.
export function parseTasksResponse(value: unknown): TaskItem[] | null {
  if (typeof value !== 'object' || value === null || !('tasks' in value) || !Array.isArray(value.tasks)) return null
  const tasks: TaskItem[] = []
  for (const item of value.tasks) {
    if (typeof item !== 'object' || item === null) return null
    if (!('page' in item) || typeof item.page !== 'string') return null
    if (!('id' in item) || typeof item.id !== 'string') return null
    if (!('text' in item) || typeof item.text !== 'string') return null
    if (!('done' in item) || typeof item.done !== 'boolean') return null
    tasks.push({ page: item.page, id: item.id, text: item.text, done: item.done })
  }
  return tasks
}
