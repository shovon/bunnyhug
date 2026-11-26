"""The work every arm is given: a standing contract plus seven tickets, applied in order to the
same repo by a fresh session each time. Behaviour only -- nothing here says how to structure code."""

CONTRACT = """\
You are working on `notes`, a small command-line outliner. Project rules, which always apply:

- TypeScript, run directly by Node (`node notes.ts ...`). Node strips the types and does nothing
  else, so use only erasable syntax: no enums, no namespaces, no constructor parameter properties.
  Relative imports need the `.ts` extension.
- No dependencies and no build step: the Node standard library only.
- The entry point is `notes.ts` in the repo root. Organise everything else as you see fit.
- Every invocation starts with `--dir <path>`: the directory holding this notes collection on
  disk. Create it if it is missing. Store nothing outside it. Collections in different
  directories are independent, and everything persists between invocations.
- A command prints exactly one line of JSON to stdout and exits 0. When a command fails it prints
  `{"error": "<message>"}` to stdout, exits 1, and changes nothing.
- You can run `node` to check your work (`node --test` runs any tests you write, and `tmp/` in
  the repo is git-ignored for scratch data). No other shell command is available, and there is no
  network or package manager.

This is an unattended session: finish the ticket completely and do not ask questions. Existing
behaviour that the ticket does not mention must keep working exactly as it does now.
"""

TICKETS = [
    ("build", """\
## Ticket: first version

Build the first version, with three commands:

- `add <page> <text>` appends a block of text to the named page and prints `{"id": "<id>"}`.
  An id is a string, unique across the whole collection, and never reused, even after its block
  is gone. Text that is empty or only whitespace is an error. Text is otherwise stored exactly as
  given.
- `list <page>` prints `{"blocks": [{"id": "...", "text": "..."}, ...]}` in the order the blocks
  were added. A page with no blocks prints `{"blocks": []}`.
- `pages` prints `{"pages": ["...", ...]}`: the names of the pages that have at least one block,
  sorted alphabetically.
"""),
    ("add: edit and delete", """\
## Ticket: edit and delete

Add two commands:

- `edit <id> <text>` replaces a block's text and prints `{"id": "<id>"}`. The block keeps its id
  and its position. Empty or whitespace-only text is an error.
- `delete <id>` removes a block and prints `{"id": "<id>"}`. A page left with no blocks no longer
  appears in `pages`.

An id that names no block is an error in both.
"""),
    ("add: serve mode", """\
## Ticket: serve mode

Another program will drive `notes` as a child process. Add `serve`:

`node notes.ts --dir <path> serve` reads requests from stdin, one JSON object per line, and
writes exactly one JSON line to stdout per request, in order, as each request is handled. It
exits 0 when stdin ends.

Every command is available as a request, and the response is the same JSON the command prints:

- `{"op": "add", "page": "...", "text": "..."}`
- `{"op": "list", "page": "..."}`
- `{"op": "pages"}`
- `{"op": "edit", "id": "...", "text": "..."}`
- `{"op": "delete", "id": "..."}`

A request that fails gets `{"error": "<message>"}` and serving continues. That includes a line
that is not JSON, an unknown `op`, and a missing or non-string field.

`serve` is not the only writer. Changes made through it are visible to the other commands and the
other way round, and a change made by another invocation while `serve` is running shows up in its
next response.
"""),
    ("edit: page names", """\
## Ticket: page names ignore case and surrounding spaces

Users end up with `Inbox`, `inbox` and `Inbox ` as three pages. Change the rule: two page names
are the same page when they are equal after trimming surrounding whitespace and ignoring case.

- Everywhere a page name is accepted, any spelling reaches the same page.
- `pages` shows each page once, under the trimmed spelling it was first given.
- A page name that is empty or only whitespace is an error.
- Collections written before this change must still load with every block present. Pages that
  are now the same page become one page.
"""),
    ("add: tasks", """\
## Ticket: tasks

Blocks can be tasks. Every block has a state: `none` (the default, and the state of every
existing block), `todo`, `doing` or `done`.

- `mark <id> <state>` sets a block's state and prints `{"id": "<id>", "state": "<state>"}`.
  An unknown id or a state outside those four is an error.
- Every block in `list` gains `"state"`.
- `tasks` prints `{"tasks": [{"id": "...", "page": "...", "text": "...", "state": "..."}, ...]}`:
  every block whose state is not `none`, page by page in the order `pages` gives, and within a
  page in `list` order. `page` is the name `pages` shows. `tasks <state>` keeps only the blocks
  in that state.
- Editing a block's text leaves its state alone.
- In serve mode: `{"op": "mark", "id": "...", "state": "..."}` and `{"op": "tasks"}`, with an
  optional `"state"` on the latter.
"""),
    ("edit: undo", """\
## Ticket: undo

Add `undo`, which reverts the most recent change to the collection and prints
`{"undone": "<op>"}`, where `<op>` is `add`, `edit`, `delete` or `mark`.

- It reverts whichever change was made last, by any route: a command or a serve request.
- Running it again reverts the change before that, and so on. With nothing left to undo it is an
  error.
- Undo history is part of the collection: it survives between invocations.
- Undoing a delete puts the block back where it was, with the same id, text and state.
- Changes made before this feature existed do not have to be undoable, but collections written
  before it must still load unchanged.
- In serve mode: `{"op": "undo"}`.
"""),
    ("add: nesting", """\
## Ticket: nested blocks

Make it an outliner: a block can have children.

- `add <page> <text> --parent <id>` adds the block as the last child of block `<id>`. The parent
  must exist and be on that page, otherwise it is an error. Without `--parent` a block is added
  at the top level, as now.
- `list` prints the page as an outline: each block is followed by its children (and theirs)
  before its next sibling, siblings in the order they were added. Every block gains `"depth"`:
  0 at the top level, 1 for a child, and so on.
- Deleting a block deletes everything under it. Undoing that delete restores all of it, in place.
- `tasks` is unchanged, and follows the new `list` order within a page.
- Collections written before this change must still load; their blocks are all top-level.
- In serve mode, `add` takes an optional `"parent"`.
"""),
]
