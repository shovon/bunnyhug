import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  consistentRead,
  deleteBlock,
  fetchPage,
  POLL_INTERVAL_MS,
  postBlock,
  postDuplicate,
  putBlock,
  putCollapsed,
  putDone,
  putIndent,
  putOutdent,
  putTask,
} from './client.ts'
import {
  acceptBlockText,
  indentBlockById,
  outdentBlockById,
  outlineOf,
  type Block,
  type OutlineNode,
} from './rules.ts'

// The block being edited: its id and the text in its textbox.
type Editing = { id: string; text: string }

// One page: its name as the heading, its blocks as an outline, and the box that adds a block.
// The parent keys this component by page name, so each page starts fresh. `revision` changes after an undo,
// so the blocks reload at once.
export function PageView({ name, revision, onChanged }: { name: string; revision: number; onChanged: () => void }) {
  // The heading is the page's name as the server holds it, which may differ in case or spacing from `name`.
  const [title, setTitle] = useState(name)
  const [blocks, setBlocks] = useState<Block[]>([])
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<Editing | null>(null)

  // Loads the page now, then every POLL_INTERVAL_MS, so changes made elsewhere appear. Only the
  // title and blocks are replaced: the New block and Edit block state is left alone, and so is focus.
  const sync = useCallback(() => {
    consistentRead(() => fetchPage(name))
      .then((loaded) => {
        if (loaded === null) return
        setTitle(loaded.name)
        setBlocks(loaded.blocks)
      })
      .catch(console.error)
  }, [name])

  useEffect(() => {
    sync()
    const timer = setInterval(sync, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [sync, revision])

  // Runs a change, then reloads the blocks and the navigation (the page may have gained or lost its only block).
  function changed(request: Promise<void>) {
    request
      .catch(console.error)
      .finally(() => {
        sync()
        onChanged()
      })
  }

  function addBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = acceptBlockText(draft)
    if (text === null) return
    setDraft('')
    changed(postBlock(name, text))
  }

  // Enter saves; blank text, like Escape, leaves the block as it was. Either way the textbox closes.
  function finishEdit(id: string, input: string) {
    setEditing(null)
    const text = acceptBlockText(input)
    if (text === null) return
    changed(putBlock(name, id, text))
  }

  function removeBlock(id: string) {
    setEditing(null)
    changed(deleteBlock(name, id))
  }

  // The blocks as the outline nests them: each block's children are a list inside its list item, unless collapsed.
  function renderBlocks(nodes: OutlineNode[]): ReactNode {
    return nodes.map(({ block, children }) => (
      <li key={block.id}>
        {editing?.id === block.id ? (
          <input
            type="text"
            aria-label="Edit block"
            autoFocus
            value={editing.text}
            onChange={(event) => setEditing({ id: block.id, text: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') finishEdit(block.id, editing.text)
              else if (event.key === 'Escape') setEditing(null)
            }}
          />
        ) : (
          <button
            type="button"
            data-testid="block-text"
            onClick={() => setEditing({ id: block.id, text: block.text })}
          >
            {block.text}
          </button>
        )}
        <input
          type="checkbox"
          aria-label="Task"
          checked={block.task}
          onChange={() => changed(putTask(name, block.id, !block.task))}
        />
        {block.task && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={block.done}
            onChange={() => changed(putDone(name, block.id, !block.done))}
          />
        )}
        <button
          type="button"
          disabled={indentBlockById(blocks, block.id) === null}
          onClick={() => changed(putIndent(name, block.id))}
        >
          Indent
        </button>
        <button
          type="button"
          disabled={outdentBlockById(blocks, block.id) === null}
          onClick={() => changed(putOutdent(name, block.id))}
        >
          Outdent
        </button>
        <button type="button" onClick={() => changed(postDuplicate(name, block.id))}>
          Duplicate
        </button>
        {children.length > 0 && (
          <button type="button" onClick={() => changed(putCollapsed(name, block.id, !block.collapsed))}>
            {block.collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}
        <button type="button" onClick={() => removeBlock(block.id)}>
          Delete
        </button>
        {children.length > 0 && !block.collapsed && <ul>{renderBlocks(children)}</ul>}
      </li>
    ))
  }

  return (
    <>
      <h1>{title}</h1>
      <ul aria-label="Blocks">{renderBlocks(outlineOf(blocks))}</ul>
      <form onSubmit={addBlock}>
        <input
          type="text"
          aria-label="New block"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </form>
    </>
  )
}
