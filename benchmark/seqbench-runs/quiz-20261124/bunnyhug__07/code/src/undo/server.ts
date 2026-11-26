// Server side of the undo slice: GET /api/undo reports what Undo would revert; POST /api/undo reverts it.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { inOrder } from '../in-order.ts'
import { nextUndo, undoLast } from '../pages/store.ts'

// Handles /api/undo. Returns false for anything else, which the caller serves.
export async function handleUndoApi(req: IncomingMessage, res: ServerResponse, dir: string): Promise<boolean> {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')
  if (pathname !== '/api/undo') return false
  try {
    if (req.method === 'GET') {
      send(res, 200, { next: await nextUndo(dir) })
    } else if (req.method === 'POST') {
      const change = await inOrder(() => undoLast(dir))
      if (change === null) send(res, 409, { error: 'nothing to undo' })
      else send(res, 200, { undone: change })
    } else {
      send(res, 405, { error: 'use GET or POST' })
    }
  } catch (error) {
    console.error(error)
    send(res, 500, { error: 'internal error' })
  }
  return true
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}
