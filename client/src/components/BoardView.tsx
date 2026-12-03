import { useMemo, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { CircleDashed, Plus } from 'lucide-react'
import type { BoardSnapshot } from '../lib/types'
import { canWriteColumn } from '../lib/permissions'
import { BoardColumnView } from './BoardColumn'
import { CardTile } from './CardTile'

interface BoardViewProps {
  board: BoardSnapshot
  userId: string
  search: string
  myCardsOnly: boolean
  live: boolean
  syncing: boolean
  pendingCardIds: Set<string>
  onOpenCard: (cardId: string) => void
  onCreateCard: (columnId: string, title: string) => Promise<void>
  onMoveCard: (cardId: string, toColumnId: string, index: number) => void
  onOpenColumnSettings: (columnId?: string) => void
  onAddColumn: () => void
}

export function BoardView({
  board,
  userId,
  search,
  myCardsOnly,
  live,
  syncing,
  pendingCardIds,
  onOpenCard,
  onCreateCard,
  onMoveCard,
  onOpenColumnSettings,
  onAddColumn,
}: BoardViewProps) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const filterActive = search.trim().length > 0 || myCardsOnly
  const query = search.trim().toLowerCase()

  const filteredColumns = useMemo(
    () =>
      board.columns.map((column) => ({
        ...column,
        cards: column.cards.filter((card) => {
          if (myCardsOnly && card.assignee?.id !== userId) return false
          if (!query) return true
          return (
            card.title.toLowerCase().includes(query) ||
            card.description.toLowerCase().includes(query) ||
            card.priority.toLowerCase().includes(query) ||
            card.labels.some((label) => label.toLowerCase().includes(query)) ||
            card.assignee?.name.toLowerCase().includes(query)
          )
        }),
      })),
    [board.columns, myCardsOnly, query, userId],
  )

  const activeCard = useMemo(() => {
    if (!activeId) return null
    for (const column of board.columns) {
      const card = column.cards.find((candidate) => candidate.id === activeId)
      if (card) return card
    }
    return null
  }, [activeId, board.columns])

  const dragDisabled = filterActive || !board.permissions.canEditCards || !live || syncing

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
    const { active, over } = event
    if (!over) return

    const activeCardId = String(active.id)
    const overId = String(over.id)

    let targetColumnId: string | null = null
    let targetIndex = 0

    if (overId.startsWith('column:')) {
      targetColumnId = overId.slice('column:'.length)
      const target = board.columns.find((column) => column.id === targetColumnId)
      if (!target) return
      targetIndex = target.cards.filter((card) => card.id !== activeCardId).length
    } else {
      for (const column of board.columns) {
        const index = column.cards.findIndex((card) => card.id === overId)
        if (index >= 0) {
          targetColumnId = column.id
          targetIndex = index
          break
        }
      }
    }

    if (!targetColumnId) return

    const sourceColumn = board.columns.find((column) =>
      column.cards.some((card) => card.id === activeCardId),
    )
    if (!sourceColumn) return

    const currentIndex = sourceColumn.cards.findIndex((card) => card.id === activeCardId)
    if (sourceColumn.id === targetColumnId) {
      const clamped = Math.min(targetIndex, sourceColumn.cards.length - 1)
      if (currentIndex === clamped) return
    }

    if (!canWriteColumn(board.role, sourceColumn.writeRole)) return
    const targetColumn = board.columns.find((column) => column.id === targetColumnId)
    if (!targetColumn || !canWriteColumn(board.role, targetColumn.writeRole)) return

    onMoveCard(activeCardId, targetColumnId, targetIndex)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className={`board-scroll ${filterActive ? 'is-filtered' : ''}`}>
        <div className="board-columns">
          {filteredColumns.map((column) => (
            <BoardColumnView
              key={column.id}
              column={column}
              role={board.role}
              dragDisabled={dragDisabled}
              pendingCardIds={pendingCardIds}
              onOpenCard={onOpenCard}
              onCreateCard={onCreateCard}
              onOpenColumnSettings={onOpenColumnSettings}
              filterActive={filterActive}
            />
          ))}

          {board.permissions.canManageColumns && (
            <button type="button" className="add-column-tile" onClick={onAddColumn}>
              <span className="add-column-icon">
                <Plus size={18} />
              </span>
              <strong>Add another column</strong>
              <span>Shape the flow of work</span>
            </button>
          )}
        </div>

        {filteredColumns.every((column) => column.cards.length === 0) && filterActive && (
          <div className="filter-empty-state">
            <CircleDashed size={22} />
            <span>No cards match this view.</span>
            <small>Clear the search or switch back to all cards.</small>
          </div>
        )}

        {dragDisabled && !filterActive && (
          <div className="board-drag-note">
            {!live ? 'Reconnecting to live updates — card moves are paused.' : 'View-only board — drag and drop is disabled.'}
          </div>
        )}
      </div>

      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }}>
        {activeCard && (
          <div className="drag-overlay-card">
            <CardTile card={activeCard} overlay canDrag />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
