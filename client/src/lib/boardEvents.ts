import type {
  BoardColumn,
  BoardEvent,
  BoardSnapshot,
  Card,
  CardMovedData,
  CardDeletedData,
  ColumnDeletedData,
  Member,
} from './types'
import { permissionsForRole } from './permissions'

export function findCard(board: BoardSnapshot, cardId: string): { card: Card; column: BoardColumn } | null {
  for (const column of board.columns) {
    const card = column.cards.find((candidate) => candidate.id === cardId)
    if (card) return { card, column }
  }
  return null
}

export function findColumn(board: BoardSnapshot, columnId: string): BoardColumn | null {
  return board.columns.find((column) => column.id === columnId) ?? null
}

export function moveCardLocally(
  board: BoardSnapshot,
  cardId: string,
  toColumnId: string,
  targetIndex: number,
): BoardSnapshot {
  const source = findCard(board, cardId)
  const target = findColumn(board, toColumnId)
  if (!source || !target) return board

  const moving: Card = { ...source.card, columnId: toColumnId }
  if (source.column.id === target.id) {
    const cards = source.column.cards.filter((card) => card.id !== cardId)
    cards.splice(Math.max(0, Math.min(targetIndex, cards.length)), 0, moving)
    return {
      ...board,
      columns: board.columns.map((column) =>
        column.id === target.id ? { ...column, cards } : column,
      ),
    }
  }

  const sourceCards = source.column.cards.filter((card) => card.id !== cardId)
  const targetCards = target.cards.filter((card) => card.id !== cardId)
  targetCards.splice(Math.max(0, Math.min(targetIndex, targetCards.length)), 0, moving)

  return {
    ...board,
    columns: board.columns.map((column) => {
      if (column.id === source.column.id) return { ...column, cards: sourceCards }
      if (column.id === target.id) return { ...column, cards: targetCards }
      return column
    }),
  }
}

export function upsertCard(board: BoardSnapshot, card: Card): BoardSnapshot {
  let found = false
  const columns = board.columns.map((column) => {
    const existingIndex = column.cards.findIndex((candidate) => candidate.id === card.id)
    if (existingIndex >= 0) {
      found = true
      const cards = [...column.cards]
      cards[existingIndex] = card
      return { ...column, cards }
    }
    if (column.id === card.columnId) {
      found = true
      return { ...column, cards: [...column.cards, card] }
    }
    return column
  })

  return found ? { ...board, columns } : board
}

export function removeCardLocally(
  board: BoardSnapshot,
  cardId: string,
  columnId?: string,
): BoardSnapshot {
  return {
    ...board,
    columns: board.columns.map((column) =>
      column.id === columnId || column.cards.some((card) => card.id === cardId)
        ? { ...column, cards: column.cards.filter((card) => card.id !== cardId) }
        : column,
    ),
  }
}

function orderCards(board: BoardSnapshot, orders: { columnId: string; cardIds: string[]; incoming?: Card }[]) {
  const orderMap = new Map(orders.map((entry) => [entry.columnId, entry]))
  return board.columns.map((column) => {
    const order = orderMap.get(column.id)
    if (!order) return column

    const byId = new Map(column.cards.map((card) => [card.id, card]))
    if (order.incoming) byId.set(order.incoming.id, order.incoming)
    const cards = order.cardIds
      .map((id) => byId.get(id))
      .filter((card): card is Card => Boolean(card))

    return { ...column, cards }
  })
}

export function applyBoardEvent(
  board: BoardSnapshot | null,
  event: BoardEvent,
  currentUserId: string,
): BoardSnapshot | null {
  if (!board || event.boardId !== board.id) return board
  if (event.version < board.version) return board

  const version = Math.max(board.version, event.version)
  let next: BoardSnapshot = { ...board, version }

  switch (event.type) {
    case 'card.moved': {
      const data = event.data as CardMovedData
      const incoming = data.card
      const orders = [
        {
          columnId: data.fromColumnId,
          cardIds: data.fromColumnId === data.toColumnId ? data.targetOrder : data.sourceOrder,
          incoming: undefined,
        },
        { columnId: data.toColumnId, cardIds: data.targetOrder, incoming },
      ]
      next = { ...next, columns: orderCards(next, orders) }
      break
    }
    case 'card.created': {
      next = upsertCard(next, event.data as Card)
      break
    }
    case 'card.updated': {
      next = upsertCard(next, event.data as Card)
      break
    }
    case 'card.deleted': {
      const data = event.data as CardDeletedData
      const without = removeCardLocally(next, data.cardId, data.columnId)
      next = {
        ...without,
        columns: without.columns.map((column) =>
          column.id === data.columnId
            ? {
                ...column,
                cards: data.columnOrder
                  .map((id) => column.cards.find((card) => card.id === id))
                  .filter((card): card is Card => Boolean(card)),
              }
            : column,
        ),
      }
      break
    }
    case 'column.created': {
      const incoming = event.data as BoardColumn
      const exists = next.columns.some((column) => column.id === incoming.id)
      const columns = exists
        ? next.columns.map((column) => (column.id === incoming.id ? incoming : column))
        : [...next.columns, incoming]
      next = {
        ...next,
        columns: columns.sort((a, b) => a.position - b.position),
      }
      break
    }
    case 'column.updated': {
      const incoming = event.data as BoardColumn
      next = {
        ...next,
        columns: next.columns.map((column) =>
          column.id === incoming.id
            ? { ...incoming, cards: incoming.cards.length ? incoming.cards : column.cards }
            : column,
        ),
      }
      break
    }
    case 'column.deleted': {
      const data = event.data as ColumnDeletedData
      next = {
        ...next,
        columns: next.columns
          .filter((column) => column.id !== data.columnId)
          .map((column, index) => ({ ...column, position: index })),
      }
      break
    }
    case 'board.updated': {
      const data = event.data as { name: string; description: string; accent: string }
      next = { ...next, ...data }
      break
    }
    case 'member.added': {
      const incoming = event.data as Member
      if (!next.members.some((member) => member.id === incoming.id)) {
        next = { ...next, members: [...next.members, incoming] }
      }
      break
    }
    case 'member.updated': {
      const incoming = event.data as Member
      next = {
        ...next,
        members: next.members.map((member) => (member.id === incoming.id ? incoming : member)),
      }
      if (incoming.id === currentUserId) {
        next = {
          ...next,
          role: incoming.role,
          permissions: permissionsForRole(incoming.role),
        }
      }
      break
    }
    case 'member.removed': {
      const data = event.data as { userId: string }
      next = {
        ...next,
        members: next.members.filter((member) => member.id !== data.userId),
        columns: next.columns.map((column) => ({
          ...column,
          cards: column.cards.map((card) =>
            card.assignee?.id === data.userId ? { ...card, assignee: null } : card,
          ),
        })),
      }
      break
    }
    default:
      break
  }

  if (event.activity) {
    const activity = event.activity
    const exists = next.activity.some((item) => item.id === activity.id)
    if (!exists) {
      next = {
        ...next,
        activity: [activity, ...next.activity].slice(0, 100),
      }
    }
  }

  if (event.actor && event.activity) {
    next = { ...next, updatedAt: event.activity.createdAt }
  }

  return next
}

export function totalCards(board: BoardSnapshot): number {
  return board.columns.reduce((count, column) => count + column.cards.length, 0)
}
