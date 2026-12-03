import type { BoardRole, Permissions } from './types'

export const ROLE_LABELS: Record<BoardRole, string> = {
  Viewer: 'Viewer',
  Member: 'Member',
  Admin: 'Admin',
  Owner: 'Owner',
}

const RANK: Record<BoardRole, number> = {
  Viewer: 1,
  Member: 2,
  Admin: 3,
  Owner: 4,
}

export function roleAtLeast(role: BoardRole, minimum: BoardRole): boolean {
  return RANK[role] >= RANK[minimum]
}

export function permissionsForRole(role: BoardRole): Permissions {
  return {
    canEditBoard: roleAtLeast(role, 'Admin'),
    canManageMembers: roleAtLeast(role, 'Admin'),
    canManageColumns: roleAtLeast(role, 'Admin'),
    canEditCards: roleAtLeast(role, 'Member'),
  }
}

export function canWriteColumn(role: BoardRole, writeRole: BoardRole): boolean {
  return roleAtLeast(role, 'Member') && roleAtLeast(role, writeRole)
}

export function roleDescription(role: BoardRole): string {
  switch (role) {
    case 'Owner':
      return 'Full control, including deleting the board'
    case 'Admin':
      return 'Can edit the board, columns and members'
    case 'Member':
      return 'Can create, edit and move cards'
    case 'Viewer':
      return 'Read-only access to the board'
  }
}

export function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}
