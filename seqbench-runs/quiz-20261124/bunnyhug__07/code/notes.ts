// The command line of the notes collection.   node notes.ts --dir <path> add <page> <text> | list <page> | duplicate <id> | undo
import { runCli } from './src/pages/cli.ts'

const args = process.argv.slice(2)
const at = args.indexOf('--dir')
const dir = at === -1 ? undefined : args[at + 1]
const rest = at === -1 ? args : [...args.slice(0, at), ...args.slice(at + 2)]
const { exitCode, body } = await runCli(dir, rest)
console.log(JSON.stringify(body))
process.exitCode = exitCode
