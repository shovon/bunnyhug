// The collection as a library: no server, no browser.   const notes = await openNotes(dir)
import { handle, type Req } from './domain.ts'

export function openNotes(dir: string) {
  const call = (req: Req) => handle(dir, req) as Record<string, unknown>
  return {
    add: (page: string, text: string, opts: { parent?: string } = {}) =>
      call(opts.parent === undefined ? { op: 'add', page, text } : { op: 'add', page, text, parent: opts.parent }),
    edit: (id: string, text: string) => call({ op: 'edit', id, text }),
    remove: (id: string) => call({ op: 'delete', id }),
    setTask: (id: string, value: boolean) => call({ op: 'task', id, value }),
    setDone: (id: string, value: boolean) => call({ op: 'done', id, value }),
    indent: (id: string) => call({ op: 'indent', id }),
    outdent: (id: string) => call({ op: 'outdent', id }),
    duplicate: (id: string) => call({ op: 'duplicate', id }),
    undo: () => call({ op: 'undo' }),
    list: (page: string) => call({ op: 'list', page }),
    count: (page: string) => call({ op: 'count', page }),
    pages: () => ({ pages: call({ op: 'view' }).pages }),
    tasks: () => ({ tasks: call({ op: 'view' }).tasks }),
    close: () => {},
  }
}
