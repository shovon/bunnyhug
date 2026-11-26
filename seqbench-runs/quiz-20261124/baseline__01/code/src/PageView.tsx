import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import {
  addBlock,
  deleteBlock,
  duplicateBlock,
  fetchOutline,
  indentBlock,
  outdentBlock,
  POLL_MS,
  updateBlock,
  updateFlags,
  withFlags,
  type Flags,
  type OutlineBlock,
} from './api.ts'
import { blockText } from './blockText.ts'

type Props = {
  name: string
  // Changes each time an undo is made, so the blocks reload at once.
  revision: number
  // Called after a block is added, edited, deleted, moved or its flags change, so the Pages navigation and Undo catch up.
  onChange: () => void
}

export default function PageView({ name, revision, onChange }: Props) {
  const [blocks, setBlocks] = useState<OutlineBlock[]>([])
  const [draft, setDraft] = useState('')
  // The block being edited, its id, and the text typed so far. Null when no block is being edited.
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const inputId = useId()
  // Requests are numbered as they are sent. A reply is shown only if no later request has been shown,
  // so a slow reply from before a change cannot overwrite the blocks of a newer one.
  const requests = useRef({ sent: 0, shown: 0 })

  // Loads the page's blocks. It runs on a timer, so changes made elsewhere appear without a reload;
  // it touches only the blocks, never the draft or the block being edited.
  const refresh = useCallback(() => {
    const request = ++requests.current.sent
    fetchOutline(name)
      .then((loaded) => {
        if (request <= requests.current.shown) return
        requests.current.shown = request
        setBlocks((current) => (JSON.stringify(current) === JSON.stringify(loaded) ? current : loaded))
      })
      .catch((error) => console.error(error))
  }, [name, revision])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [refresh])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const typed = draft
    const text = blockText(typed)
    if (text === null) return
    setDraft('')
    try {
      await addBlock(name, text)
      refresh()
      onChange()
    } catch (error) {
      console.error(error)
      setDraft((latest) => latest || typed)
    }
  }

  function startEdit(block: OutlineBlock) {
    setEditing({ id: block.id, text: block.text })
  }

  // Enter saves the edit; Escape abandons it. Blank text, or more than 500 characters, leaves the block as it was.
  async function editKey(event: KeyboardEvent<HTMLInputElement>, block: OutlineBlock, typed: string) {
    if (event.key === 'Escape') {
      setEditing(null)
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    setEditing(null)
    const text = blockText(typed)
    if (text === null || text === block.text) return
    try {
      await updateBlock(name, block.id, text)
      refresh()
      onChange()
    } catch (error) {
      console.error(error)
    }
  }

  // Sets a block's Task or Done flag. The new flags show at once; the page is then reloaded from the server.
  async function setFlags(block: OutlineBlock, flags: Flags) {
    const request = ++requests.current.sent
    requests.current.shown = request
    setBlocks((current) => current.map((other) => (other.id === block.id ? withFlags(other, flags) : other)))
    try {
      await updateFlags(name, block.id, flags)
    } catch (error) {
      console.error(error)
    }
    refresh()
    onChange()
  }

  // Moves a block one level in (under the block above it) or out (after its parent), then reloads the page.
  async function move(id: string, indent: boolean) {
    try {
      if (indent) await indentBlock(name, id)
      else await outdentBlock(name, id)
      refresh()
      onChange()
    } catch (error) {
      console.error(error)
    }
  }

  // Shows or hides a block's children. Collapsing is not a change, so Undo does not wait for it.
  async function setCollapsed(block: OutlineBlock, collapsed: boolean) {
    try {
      await updateFlags(name, block.id, { collapsed })
    } catch (error) {
      console.error(error)
    }
    refresh()
  }

  // Adds a copy of the block, with the blocks under it, right after it; then reloads the page.
  async function duplicate(id: string) {
    try {
      await duplicateBlock(name, id)
      refresh()
      onChange()
    } catch (error) {
      console.error(error)
    }
  }

  async function remove(id: string) {
    setEditing(null)
    try {
      await deleteBlock(name, id)
      refresh()
      onChange()
    } catch (error) {
      console.error(error)
    }
  }

  // The blocks under each block, in order; the top level is under null.
  const under = new Map<string | null, OutlineBlock[]>()
  for (const block of blocks) under.set(block.parent, [...(under.get(block.parent) ?? []), block])

  // The list items for the blocks under `parent`. A block's own children are a list inside its item.
  function renderLevel(parent: string | null) {
    const siblings = under.get(parent) ?? []
    return siblings.map((block, index) => {
      const children = under.get(block.id) ?? []
      return (
        <li key={block.id}>
          {editing?.id === block.id ? (
            <input
              type="text"
              aria-label="Edit block"
              autoFocus
              value={editing.text}
              onChange={(event) => setEditing({ id: block.id, text: event.target.value })}
              onKeyDown={(event) => editKey(event, block, editing.text)}
            />
          ) : (
            <span data-testid="block-text" onClick={() => startEdit(block)}>
              {block.text}
            </span>
          )}{' '}
          <input
            type="checkbox"
            aria-label="Task"
            checked={block.task}
            onChange={(event) => setFlags(block, { task: event.target.checked })}
          />{' '}
          {block.task && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={block.done}
              onChange={(event) => setFlags(block, { done: event.target.checked })}
            />
          )}{' '}
          <button type="button" disabled={index === 0} onClick={() => move(block.id, true)}>
            Indent
          </button>{' '}
          <button type="button" disabled={block.parent === null} onClick={() => move(block.id, false)}>
            Outdent
          </button>{' '}
          {children.length > 0 && (
            <button type="button" onClick={() => setCollapsed(block, !block.collapsed)}>
              {block.collapsed ? 'Expand' : 'Collapse'}
            </button>
          )}{' '}
          <button type="button" onClick={() => duplicate(block.id)}>
            Duplicate
          </button>{' '}
          <button type="button" onClick={() => remove(block.id)}>
            Delete
          </button>
          {children.length > 0 && !block.collapsed && <ul>{renderLevel(block.id)}</ul>}
        </li>
      )
    })
  }

  return (
    <>
      <h1>{name}</h1>
      <ul aria-label="Blocks">{renderLevel(null)}</ul>
      <form onSubmit={submit}>
        <label htmlFor={inputId}>New block</label>{' '}
        <input id={inputId} type="text" value={draft} onChange={(event) => setDraft(event.target.value)} />
      </form>
    </>
  )
}
