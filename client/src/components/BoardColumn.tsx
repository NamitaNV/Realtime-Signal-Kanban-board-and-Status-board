import { useState, type FormEvent, type HTMLAttributes, type KeyboardEvent } from 'react'
import { useDroppable } from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowUpRight, LockKeyhole, Plus, Settings2, X } from 'lucide-react'
import type { BoardColumn, BoardRole, Card } from '../lib/types'
import { canWriteColumn } from '../lib/permissions'
import { CardTile } from './CardTile'

interface BoardColumnProps {
  column: BoardColumn
  role: BoardRole
  dragDisabled: boolean
  pendingCardIds: Set<string>
  onOpenCard: (cardId: string) => void
  onCreateCard: (columnId: string, title: string) => Promise<void>
  onOpenColumnSettings: (columnId: string) => void
  filterActive: boolean
}

function SortableCard({
  card,
  canDrag,
  pending,
  onOpen,
}: {
  card: Card
  canDrag: boolean
  pending: boolean
  onOpen: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: !canDrag,
    data: { type: 'card', columnId: card.columnId },
  })

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`sortable-card ${isDragging ? 'is-dragging' : ''} ${
        canDrag ? 'is-draggable' : 'is-locked'
      }`}
    >
      <CardTile
        card={card}
        pending={pending}
        canDrag={canDrag}
        onOpen={onOpen}
        dragProps={
          canDrag
            ? ({ ...attributes, ...listeners } as HTMLAttributes<HTMLElement>)
            : undefined
        }
      />
    </div>
  )
}

export function BoardColumnView({
  column,
  role,
  dragDisabled,
  pendingCardIds,
  onOpenCard,
  onCreateCard,
  onOpenColumnSettings,
  filterActive,
}: BoardColumnProps) {
  const [composing, setComposing] = useState(false)
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const canWrite = canWriteColumn(role, column.writeRole)
  const atLimit = column.wipLimit !== null && column.cards.length >= column.wipLimit
  const overLimit = column.wipLimit !== null && column.cards.length > column.wipLimit
  const locked = column.writeRole === 'Admin' && role === 'Member'

  const { setNodeRef, isOver } = useDroppable({
    id: `column:${column.id}`,
    disabled: dragDisabled,
    data: { type: 'column', columnId: column.id },
  })

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    const trimmed = title.trim()
    if (!trimmed || saving) return

    setSaving(true)
    try {
      await onCreateCard(column.id, trimmed)
      setTitle('')
      setComposing(false)
    } catch {
      // The parent surfaces the error; keep the composer open with the draft.
    } finally {
      setSaving(false)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void submit()
    }
    if (event.key === 'Escape') {
      setComposing(false)
      setTitle('')
    }
  }

  return (
    <section
      ref={setNodeRef}
      className={`board-column ${isOver ? 'is-over' : ''} ${overLimit ? 'is-over-limit' : ''}`}
      data-column-id={column.id}
      aria-label={column.title}
    >
      <div className="column-accent" style={{ backgroundColor: column.accent }} />
      <header className="column-header">
        <div className="column-title">
          <span className="column-dot" style={{ backgroundColor: column.accent }} />
          <h2>{column.title}</h2>
          <span className="column-count">{column.cards.length}</span>
          {column.wipLimit !== null && (
            <span className={`wip-badge ${overLimit ? 'over' : ''}`} title="Work-in-progress limit">
              WIP {column.cards.length}/{column.wipLimit}
            </span>
          )}
          {locked && (
            <span className="column-lock" title="Only board admins can edit or move cards here">
              <LockKeyhole size={13} />
            </span>
          )}
        </div>
        <div className="column-actions">
          {role === 'Admin' || role === 'Owner' ? (
            <button
              type="button"
              className="icon-button subtle"
              onClick={() => onOpenColumnSettings(column.id)}
              title="Column settings"
              aria-label={`Settings for ${column.title}`}
            >
              <Settings2 size={15} />
            </button>
          ) : null}
          {canWrite && (
            <button
              type="button"
              className="icon-button subtle"
              onClick={() => setComposing(true)}
              disabled={atLimit}
              title={atLimit ? 'This column is at its WIP limit' : 'Add a card'}
              aria-label={`Add card to ${column.title}`}
            >
              <Plus size={16} />
            </button>
          )}
        </div>
      </header>

      <div className="column-cards">
        <SortableContext items={column.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
          {column.cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              canDrag={canWrite && !dragDisabled}
              pending={pendingCardIds.has(card.id)}
              onOpen={() => onOpenCard(card.id)}
            />
          ))}
        </SortableContext>

        {column.cards.length === 0 && (
          <div className="column-empty">
            {filterActive ? (
              <>
                <span>No matching cards</span>
                <small>Try a different search or filter.</small>
              </>
            ) : (
              <>
                <span>Nothing here yet</span>
                <small>{canWrite ? 'Drop a card or add one below.' : 'No cards in this column.'}</small>
              </>
            )}
          </div>
        )}

        {composing && canWrite && (
          <form className="card-composer" onSubmit={submit}>
            <textarea
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="What needs to happen?"
              rows={3}
              disabled={saving}
            />
            <div className="composer-actions">
              <button type="submit" className="button button-primary button-small" disabled={!title.trim() || saving}>
                {saving ? 'Adding…' : 'Add card'}
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  setComposing(false)
                  setTitle('')
                }}
                aria-label="Cancel card"
              >
                <X size={16} />
              </button>
            </div>
          </form>
        )}
      </div>

      {!composing && canWrite && (
        <button
          type="button"
          className="add-card-button"
          onClick={() => setComposing(true)}
          disabled={atLimit}
        >
          <Plus size={15} />
          {atLimit ? 'WIP limit reached' : 'Add a card'}
          {!atLimit && <ArrowUpRight size={13} className="add-card-arrow" />}
        </button>
      )}
    </section>
  )
}
