// The command line for a notes collection. Works on the collection directly, server running or not.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
import { runCli, type CliResult } from './src/pages/cli.ts'
import { createFileStore } from './src/pages/fileStore.node.ts'

const args = process.argv.slice(2)
const at = args.indexOf('--dir')
const dir = at === -1 ? undefined : args[at + 1]
const command = at === -1 ? args : [...args.slice(0, at), ...args.slice(at + 2)]

const result: CliResult =
  dir === undefined
    ? { status: 1, body: { error: 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo' } }
    : await runCli(command, createFileStore(dir)).catch(
        (error: unknown): CliResult => ({
          status: 1,
          body: { error: error instanceof Error ? error.message : String(error) },
        }),
      )

console.log(JSON.stringify(result.body))
process.exitCode = result.status
