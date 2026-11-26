// Command line for the notes collection. It works on the --dir directory directly, whether or not a server is running on it.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]   appends a block (as the last child of <id> if given), prints {"id": "<id>"}
//   node notes.ts --dir <path> list <page>         prints {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}, in outline order
//   node notes.ts --dir <path> duplicate <id>      copies the block and everything under it right after it, prints {"id": "<id of the copy>"}
//   node notes.ts --dir <path> undo                reverts the most recent change, prints {"undone": "<what>"}
// A page name matches a page ignoring surrounding spaces and case; a blank page name is an error.
// A failed command prints {"error": "<message>"}, exits 1 and changes nothing.
import { addBlock, duplicateBlock, outlineOfPage, undo } from './store.ts'
import { cleanBlockText } from './blockText.ts'

const USAGE = 'usage: notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

function print(value: unknown): void {
  process.stdout.write(JSON.stringify(value) + '\n')
}

async function run(argv: string[]): Promise<void> {
  const at = argv.indexOf('--dir')
  const dir = at === -1 ? undefined : argv[at + 1]
  if (!dir) throw new Error('--dir <path> is required')
  const [command, page, ...words] = argv.filter((_, i) => i !== at && i !== at + 1)

  if (command === 'add') {
    if (page === undefined || page.trim() === '') throw new Error('add needs a non-blank page name')
    // --parent <id> names the block to add under; it is not part of the text.
    const flag = words.indexOf('--parent')
    let parent: string | undefined
    let textWords = words
    if (flag !== -1) {
      parent = words[flag + 1]
      if (parent === undefined || parent.trim() === '') throw new Error('--parent needs a block id')
      textWords = words.filter((_, i) => i !== flag && i !== flag + 1)
    }
    // Words given without quotes are joined back together with single spaces.
    // Blank text, or text over 500 characters once its surrounding whitespace is dropped, is an error.
    const text = cleanBlockText(textWords.join(' '))
    if (text === undefined) throw new Error('add needs non-blank text of at most 500 characters')
    const { id } = await addBlock(dir, page, text, parent)
    print({ id })
  } else if (command === 'list') {
    if (page === undefined || page.trim() === '' || words.length > 0) {
      throw new Error('list takes one non-blank page name')
    }
    print({ blocks: await outlineOfPage(dir, page) })
  } else if (command === 'duplicate') {
    if (page === undefined || page.trim() === '' || words.length > 0) throw new Error('duplicate takes one block id')
    const { id } = await duplicateBlock(dir, { id: page })
    print({ id })
  } else if (command === 'undo') {
    if (page !== undefined || words.length > 0) throw new Error('undo takes no arguments')
    print(await undo(dir))
  } else {
    throw new Error(USAGE)
  }
}

run(process.argv.slice(2)).catch((err: unknown) => {
  process.stdout.write(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }) + '\n')
  process.exitCode = 1
})
