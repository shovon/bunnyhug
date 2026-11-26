// Command line for the notes collection. Works on the collection directly, whether or not a server is running on it.
//   node notes.ts --dir <path> add <page> <text>
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
import { mkdir } from 'node:fs/promises'
import { runCommand, type CliReply } from './src/pages/cli.ts'
import { createSqliteStore } from './src/pages/sqliteStore.server.ts'

const args = process.argv.slice(2)
const at = args.indexOf('--dir')
const dir = at === -1 ? undefined : args[at + 1]
const rest = at === -1 ? args : args.filter((_, position) => position !== at && position !== at + 1)

function finish(reply: CliReply): void {
  console.log(JSON.stringify(reply.body))
  process.exitCode = reply.exitCode
}

try {
  if (dir === undefined || dir === '') throw new Error('--dir <path> is required')
  await mkdir(dir, { recursive: true })
  finish(await runCommand(rest, createSqliteStore(dir)))
} catch (error) {
  finish({ exitCode: 1, body: { error: error instanceof Error ? error.message : String(error) } })
}
