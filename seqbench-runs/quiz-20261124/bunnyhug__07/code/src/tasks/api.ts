// Browser adapter for the tasks API. Thin: it moves data and parses it with the slice's rules.
import { parseTasksResponse, type TaskItem } from './rules.ts'

export async function fetchTasks(): Promise<TaskItem[]> {
  const response = await fetch('/api/tasks')
  if (!response.ok) throw new Error(`request failed with ${response.status}`)
  const tasks = parseTasksResponse(await response.json())
  if (!tasks) throw new Error('unexpected tasks response')
  return tasks
}
