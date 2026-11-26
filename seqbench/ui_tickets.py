"""UI suite: a standing contract plus seven tickets for a notes app with a React front end, a
Node server and (from step 2) a command line. Behaviour only: nothing says how to structure code."""

ALLOWED_TOOLS = ["Bash(node:*)", "Bash(npm run build:*)", "Bash(npm test:*)"]

CONTRACT = """\
You are working on `notes`, a small outliner with a web front end. Project rules, which always
apply:

- Front end: React and TypeScript in `src/`, built by Vite. `npm run build` type-checks it and
  writes `dist/`. It must pass.
- Server: `node server.ts --dir <path> --port <n>` serves the built front end at
  `http://localhost:<n>/`. Node runs server-side code directly, stripping the types without
  checking them, so there use only erasable syntax (no enums, namespaces or constructor
  parameter properties) and give relative imports their `.ts` extension.
- `--dir <path>` is the directory holding the notes collection on disk. Create it if it is
  missing and store nothing outside it. Everything a user does is saved there: reloading the
  page or restarting the server loses nothing.
- No new dependencies: what is in package.json and the Node standard library only.
- The front end is tested in a real browser, the way a user of assistive technology finds
  things: by ARIA role and accessible name. A control named in a ticket must have exactly that
  role and name (a button named "Delete" is a `<button>` whose text or `aria-label` is
  `Delete`). The one exception: the element that shows a block's text carries
  `data-testid="block-text"` and contains nothing but that text.
- The only shell commands available are `node ...`, `npm run build` and `npm test`, each run on
  its own: no pipes, `cd`, variables or other programs, so put multi-step scenarios in a test
  file (`npm test` runs `node --test`; `tmp/` is git-ignored for scratch data). There is no
  network or package manager.

This is an unattended session: finish the ticket completely and do not ask questions. Existing
behaviour that the ticket does not mention must keep working exactly as it does now.
"""

TICKETS = [
    ("build", """\
## Ticket: first version

Build the first version: pages of text blocks.

- The address picks the page. `/#/page/<name>` shows the page with that name (URL-encoded);
  `/` goes to the page `Inbox`.
- The page's name is the level-1 heading.
- The page's blocks are a list named "Blocks": one list item per block, in the order they were
  added.
- A textbox named "New block" adds a block. Typing text and pressing Enter appends it to the
  page, empties the textbox and leaves the cursor in it. Text that is empty or only whitespace
  adds nothing. Text is shown as typed, never interpreted as markup.
- A navigation region named "Pages" has one link per page that has at least one block, sorted
  alphabetically. Each link is named after its page and leads to it.
"""),
    ("add: edit and delete", """\
## Ticket: edit and delete

- Clicking a block's text swaps it for a textbox named "Edit block", holding the text and
  focused. Enter saves the new text. Escape leaves the block as it was. Enter on text that is
  empty or only whitespace also leaves it as it was. In every case the textbox goes away.
- Each block has a button named "Delete" that removes it. A page left with no blocks drops out
  of "Pages".
"""),
    ("add: command line, live pages", """\
## Ticket: a command line, and pages that keep up

People want to add notes from scripts while the app is open.

- `node notes.ts --dir <path> add <page> <text>` appends a block to that page and prints one
  line of JSON, `{"id": "<id>"}`. `node notes.ts --dir <path> list <page>` prints
  `{"blocks": [{"id": "...", "text": "..."}, ...]}` in page order. A command that fails prints
  `{"error": "<message>"}`, exits 1 and changes nothing; `add` with empty or whitespace-only
  text fails. Successful commands exit 0.
- An id is a string, unique across the collection and never reused, even after its block is
  gone. Blocks added in the browser have ids too.
- The command line works on the collection directly, whether or not a server is running on the
  same directory.
- An open page keeps up with changes made elsewhere (the command line, another browser tab)
  within two seconds and without a reload: both its blocks and "Pages".
- Keeping up never disturbs what the user is doing: text being typed into "New block" or
  "Edit block" stays as typed, with the cursor still in it.
"""),
    ("edit: page names", """\
## Ticket: page names ignore case and surrounding spaces

Users end up with `Inbox`, `inbox` and `Inbox ` as three pages. Change the rule: two page names
are the same page when they are equal after trimming surrounding whitespace and ignoring case.

- Any spelling reaches the same page, in the address and on the command line.
- The heading and "Pages" show a page under the trimmed spelling it was first given, whichever
  spelling the address uses.
- On the command line, a page name that is empty or only whitespace is an error.
- Collections written before this change must still load with every block present. Pages that
  are now the same page become one page.
"""),
    ("add: tasks", """\
## Ticket: tasks

- Each block has a checkbox named "Task". Checking it makes the block a task; unchecking it
  makes it an ordinary block again.
- A block that is a task also has a checkbox named "Done". Other blocks have none.
- `/#/tasks` is the tasks view. Its level-1 heading is "Tasks". It has a list named "Tasks" with
  one item per task: page by page in the order "Pages" uses, and within a page in page order.
  Each item shows the task's text (marked like any block text), a link named after its page
  that leads there, and its "Done" checkbox, which works from here too.
- The tasks view has a checkbox named "Hide done" that leaves out the tasks that are done.
- Every view has a link named "All tasks" that leads to the tasks view.
- The tasks view keeps up with changes made elsewhere, as pages do.
- On the command line, every block in `list` gains `"task"` and `"done"` (true or false).
- Editing a block's text leaves Task and Done alone. Existing blocks are not tasks.
"""),
    ("edit: undo", """\
## Ticket: undo

- Every view has a button named "Undo". It reverts the most recent change to the collection:
  adding, editing or deleting a block, or changing its Task or Done. That is whichever change
  was made last, whether from this page, another tab or the command line. It is disabled when
  there is nothing to undo.
- Ctrl+Z (Cmd+Z on a Mac) does the same, except while the cursor is in a textbox, where it
  keeps its usual meaning.
- Undo again reverts the change before that, and so on. The history is part of the collection:
  it survives reloads and restarts.
- Undoing a delete puts the block back where it was, with the same text, Task and Done.
- `node notes.ts --dir <path> undo` does the same and prints `{"undone": "<what>"}`, where
  `<what>` is `add`, `edit`, `delete`, `task` or `done`. With nothing to undo it is an error.
- Changes made before this feature existed do not have to be undoable, but collections written
  before it must still load unchanged.
"""),
    ("add: outline", """\
## Ticket: an outline

Make it an outliner: blocks can sit under other blocks.

- Each block has buttons named "Indent" and "Outdent". Indent makes the block the last child of
  the block just above it at the same level, and is disabled when there is none. Outdent moves
  it out one level, to sit right after the block that was its parent, and is disabled at the top
  level. A block's own children move with it; its other siblings stay where they are.
- A block's children are shown in a list inside that block's list item, so "Blocks" is an
  outline.
- A block that has children has a button named "Collapse" that hides them; the button is then
  named "Expand" and shows them again. Whether a block is collapsed is remembered across reloads
  and restarts, but it is not a change: Undo never reverts it.
- Indent and Outdent are changes: Undo reverts them, and the command line's `undo` calls them
  `indent` and `outdent`.
- Deleting a block deletes everything under it. Undoing that restores all of it, in place.
- The tasks view follows outline order within a page, and includes tasks under collapsed blocks.
- On the command line, `add <page> <text> --parent <id>` adds the block as the last child of
  block `<id>`, which must exist and be on that page. `list` prints the outline top to bottom,
  and every block gains `"depth"`: 0 at the top level, 1 for a child, and so on.
- Collections written before this change must still load; their blocks are all top-level.
"""),
    ("edit: SQLite storage", """\
## Ticket: keep the collection in SQLite

The collection has outgrown its files, and other tools want to read it. Move it into one SQLite
database, `notes.db`, in the collection directory, using Node's built-in `node:sqlite` module.

- Everything the collection holds lives in that database: blocks, pages, Task and Done, the
  outline, what is collapsed, and the undo history. With every other file in the directory
  removed, the collection is intact. (SQLite's own companion files, such as `notes.db-wal`,
  count as part of the database.)
- For other tools, the database has a table named `blocks` with one row per block that currently
  exists, and at least the columns `id` and `text`.
- Nothing about the app's behaviour changes, in the browser or on the command line.
- A collection written before this change is moved into the database the first time the server
  or the command line opens it, with nothing lost: blocks, outline, Task and Done, and what is
  collapsed. Its undo history does not have to carry over.
- The server and the command line may use the database at the same time, as before.
"""),
    ("add: a library", """\
## Ticket: a library

Other programs want to use notes without a server or a browser. Publish the collection as a
library.

- `lib.ts` in the repo root exports `openNotes(dir)`. It needs no server and no browser: it works
  on the collection in `dir` directly, and may be used while the server and the command line are
  using the same collection. A change made through any of the three shows up in the other two.
- `openNotes(dir)` gives an object with the methods below. Each may answer directly or with a
  promise, as may `openNotes` itself; callers always `await`.
  - `add(page, text)` and `add(page, text, { parent })` answer `{ id }`
  - `edit(id, text)` and `remove(id)` answer `{ id }`
  - `setTask(id, isTask)` and `setDone(id, isDone)` answer `{ id }`
  - `indent(id)` and `outdent(id)` answer `{ id }`
  - `undo()` answers `{ undone }`, named as the command line names it
  - `list(page)` answers what the command line's `list` prints
  - `pages()` answers `{ pages: [...] }`: the names "Pages" shows, in its order
  - `tasks()` answers `{ tasks: [{ id, page, text, done }, ...] }`: the tasks the tasks view
    shows, in its order
  - `close()` releases whatever the library holds open
- Every rule holds here as it does everywhere else: page names, blank text and blank page names,
  ids, a parent on another page, removing a block with everything under it, and what undo
  reverts. What the browser prevents is an error here: indenting a block with nothing above it at
  its level, outdenting a top-level block, and `setDone` on a block that is not a task. An
  operation that breaks a rule throws an `Error` (or rejects with one) and changes nothing.
- Nothing about the app's behaviour changes, in the browser or on the command line.
"""),
    ("edit: text rules", """\
## Ticket: tidier block text

Two changes to what a block's text may be. They apply everywhere text is accepted: "New block"
and "Edit block" in the browser, `add` on the command line, and `add` and `edit` in the library.

- Surrounding whitespace is dropped: `"  milk  "` is stored, shown, listed and returned as
  `milk`. Whitespace inside the text is left alone.
- Text longer than 500 characters, counted after its surrounding whitespace is dropped, is
  refused, exactly as blank text is refused in that place: "New block" adds nothing, "Edit
  block" leaves the block as it was, the command line fails, and the library throws.
- Blocks stored before this change are left as they are.
"""),
    ("add: duplicate a block", """\
## Ticket: duplicate a block

A new operation, available every way in.

- In the browser, each block has a button named "Duplicate". It adds a copy of the block right
  after it, at the same level, with a copy of everything under it in the same arrangement.
- Every copied block gets a new id and keeps its text and whether it is a task. A copy is never
  done, and never collapsed.
- Duplicating is one change: Undo removes the whole copy at once, and the command line's `undo`
  calls it `duplicate`.
- `node notes.ts --dir <path> duplicate <id>` prints `{"id": "<id of the copy>"}`. In the library,
  `duplicate(id)` answers `{ id }`, the copy's id. An id that names no block is an error in both.
- A copy is an ordinary block from then on, everywhere: in the tasks view, on the command line,
  in the library, and in the `blocks` table.
"""),
]
