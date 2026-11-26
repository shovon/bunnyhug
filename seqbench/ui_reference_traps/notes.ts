// node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | undo
import { answer, type Req } from './domain.ts'

const args = process.argv.slice(2)
const [op, ...rest] = args.slice(2)
const at = rest.indexOf('--parent')
const dangling = at >= 0 && rest[at + 1] === undefined // "--parent" with no id after it
const parent = at >= 0 ? rest.splice(at, 2)[1] : undefined
const fields: Record<string, string[]> = { add: ['page', 'text'], list: ['page'], undo: [], duplicate: ['id'], count: ['page'] }

const { out, ok } = answer(args[1], () => {
  if (args[0] !== '--dir' || !args[1] || !(op in fields) || dangling) throw new Error('usage: notes.ts --dir <path> add|list|undo|duplicate ...')
  const req: Req = { op }
  fields[op].forEach((f, i) => {
    if (rest[i] !== undefined) req[f] = rest[i]
  })
  if (parent !== undefined) req.parent = parent
  return req
})
console.log(JSON.stringify(out))
process.exitCode = ok ? 0 : 1
