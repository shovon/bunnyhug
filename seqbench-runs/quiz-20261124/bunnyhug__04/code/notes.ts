// Command line for the notes collection. Prints one line of JSON, and exits 1 when the command fails.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]  -> {"id": "<id>"}
//   node notes.ts --dir <path> list <page>          -> {"blocks": [{"id": "...", "text": "...", "task": bool, "done": bool, "depth": n}, ...]}
//       (the outline from top to bottom; depth is 0 at the top level, 1 for a child, and so on)
//   node notes.ts --dir <path> duplicate <id>       -> {"id": "<id of the copy>"}, or an error when no block has that id
//   node notes.ts --dir <path> undo                 -> {"undone": "<add|duplicate|edit|delete|task|done|indent|outdent>"}, or an error when there is nothing to undo
import { runCommand } from './src/notes/cli/command.ts'
import { openStore } from './src/notes/server/store.ts'

const outcome = await runCommand(process.argv.slice(2), openStore)
process.stdout.write(JSON.stringify(outcome.body) + '\n')
process.exitCode = outcome.code
