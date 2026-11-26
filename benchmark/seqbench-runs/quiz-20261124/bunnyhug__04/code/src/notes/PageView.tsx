import { useId, useState, type KeyboardEvent } from 'react'
import { canIndent, parseBlockText, type Block } from './rules.ts'

// What a block's row can do to the collection.
type Actions = {
  onEdit: (id: string, text: string) => void
  onDelete: (id: string) => void
  onDuplicate: (id: string) => void
  onTask: (id: string, task: boolean) => void
  onDone: (id: string, done: boolean) => void
  onIndent: (id: string) => void
  onOutdent: (id: string) => void
  onCollapse: (id: string, collapsed: boolean) => void
}

type Props = Actions & {
  name: string
  blocks: readonly Block[]
  ready: boolean
  onAdd: (text: string) => void
}

export function PageView({ name, blocks, ready, onAdd, ...actions }: Props) {
  const [draft, setDraft] = useState('')
  // The id of the block in edit mode. Blocks are told apart by id, so a change made elsewhere cannot move the edit box onto another block.
  const [editing, setEditing] = useState<string | null>(null)
  const inputId = useId()

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    const text = parseBlockText(draft)
    if (text === null) return
    onAdd(text)
    setDraft('')
  }

  return (
    <>
      <h1>{name}</h1>
      <p>
        <label htmlFor={inputId}>New block</label>{' '}
        <input
          id={inputId}
          type="text"
          value={draft}
          disabled={!ready}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </p>
      <BlockList blocks={blocks} depth={0} editing={editing} onEditing={setEditing} actions={actions} />
    </>
  )
}

type ListProps = {
  blocks: readonly Block[]
  depth: number
  editing: string | null
  onEditing: (id: string | null) => void
  actions: Actions
}

// One level of the outline: the blocks at this level, each followed by its children in a list of their own unless they are collapsed.
function BlockList({ blocks, depth, editing, onEditing, actions }: ListProps) {
  return (
    <ul aria-label={depth === 0 ? 'Blocks' : undefined}>
      {blocks.map((block, index) => (
        <li key={block.id}>
          {editing === block.id ? (
            <EditBlock
              text={block.text}
              onSave={next => {
                onEditing(null)
                actions.onEdit(block.id, next)
              }}
              onCancel={() => onEditing(null)}
            />
          ) : (
            <button type="button" data-testid="block-text" onClick={() => onEditing(block.id)}>
              {block.text}
            </button>
          )}{' '}
          <button type="button" disabled={!canIndent(index)} onClick={() => actions.onIndent(block.id)}>
            Indent
          </button>{' '}
          <button type="button" disabled={depth === 0} onClick={() => actions.onOutdent(block.id)}>
            Outdent
          </button>{' '}
          <button
            type="button"
            onClick={() => {
              // Deleting any block ends edit mode, as it always has.
              onEditing(null)
              actions.onDelete(block.id)
            }}
          >
            Delete
          </button>{' '}
          <button type="button" onClick={() => actions.onDuplicate(block.id)}>
            Duplicate
          </button>{' '}
          {block.children !== undefined && (
            <>
              <button type="button" onClick={() => actions.onCollapse(block.id, !block.collapsed)}>
                {block.collapsed ? 'Expand' : 'Collapse'}
              </button>{' '}
            </>
          )}
          <label>
            <input
              type="checkbox"
              checked={block.task !== undefined}
              onChange={e => actions.onTask(block.id, e.target.checked)}
            />{' '}
            Task
          </label>
          {block.task !== undefined && (
            <>
              {' '}
              <label>
                <input
                  type="checkbox"
                  checked={block.task.done}
                  onChange={e => actions.onDone(block.id, e.target.checked)}
                />{' '}
                Done
              </label>
            </>
          )}
          {block.children !== undefined && !block.collapsed && (
            <BlockList
              blocks={block.children}
              depth={depth + 1}
              editing={editing}
              onEditing={onEditing}
              actions={actions}
            />
          )}
        </li>
      ))}
    </ul>
  )
}

// Edit box for one block. Enter saves non-blank text; blank text and Escape leave the block as it was.
function EditBlock({ text, onSave, onCancel }: { text: string; onSave: (text: string) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(text)

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    const next = parseBlockText(draft)
    if (next === null) onCancel()
    else onSave(next)
  }

  return (
    <input
      type="text"
      aria-label="Edit block"
      autoFocus
      value={draft}
      onChange={event => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
    />
  )
}
