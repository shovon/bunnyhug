// Server side of the tasks slice: GET /api/tasks reports every task in the collection.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readAllPages } from '../pages/store.ts'
import { taskItems } from './rules.ts'

// Handles /api/tasks. Returns false for anything else, which the caller serves.
export async function handleTasksApi(req: IncomingMessage, res: ServerResponse, dir: string): Promise<boolean> {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')
  if (pathname !== '/api/tasks') return false
  if (req.method !== 'GET') {
    send(res, 405, { error: 'use GET' })
    return true
  }
  try {
    send(res, 200, { tasks: taskItems(await readAllPages(dir)) })
  } catch (error) {
    console.error(error)
    send(res, 500, { error: 'internal error' })
  }
  return true
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}
