// The command line for the notes collection. It works on the directory directly, whether or not a
// server is running on it:
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]   -> {"id": "<id>"}
//   node notes.ts --dir <path> list <page>         -> {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}]}   in outline order
//   node notes.ts --dir <path> duplicate <id>      -> {"id": "<id of the copy>"}
//   node notes.ts --dir <path> undo               -> {"undone": "<add|edit|delete|task|done|indent|outdent|duplicate>"}
// A failed command prints {"error": "<message>"} and exits 1.   Usage: see src/pages/server/cli.ts.
import { createPageStore } from './src/pages/server/disk.ts'
import { runCommand, USAGE } from './src/pages/server/cli.ts'

const args = process.argv.slice(2)
try {
  if (args[0] !== '--dir' || !args[1]) throw new Error(USAGE)
  const output = await runCommand(createPageStore(args[1]), args.slice(2))
  console.log(JSON.stringify(output))
} catch (error) {
  console.log(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
  process.exitCode = 1
}
