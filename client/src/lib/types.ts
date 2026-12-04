export type BoardRole = 'Viewer' | 'Member' | 'Admin' | 'Owner'
export type CardPriority = 'Low' | 'Medium' | 'High' | 'Urgent'
export type ConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'offline'

export interface UserSummary {
  id: string
  name: string
  email: string
  title: string
  initials: string
  avatarColor: string
}

export interface Member extends UserSummary {
  role: BoardRole
}

export interface Card {
  id: string
  columnId: string
  title: string
  description: string
  priority: CardPriority
  position: number
  labels: string[]
  assignee: UserSummary | null
  dueDate: string | null
  createdBy: UserSummary
  createdAt: string
  updatedAt: string
}

export interface BoardColumn {
  id: string
  title: string
  accent: string
  position: number
  writeRole: BoardRole
  wipLimit: number | null
  cards: Card[]
}

export interface Activity {
  id: string
  type: string
  text: string
  actor: UserSummary
  cardId: string | null
  cardTitle: string | null
  columnTitle: string | null
  createdAt: string
}

export interface Permissions {
  canEditBoard: boolean
  canManageMembers: boolean
  canManageColumns: boolean
  canEditCards: boolean
}

export interface BoardSnapshot {
  id: string
  name: string
  description: string
  accent: string
  version: number
  role: BoardRole
  permissions: Permissions
  columns: BoardColumn[]
  members: Member[]
  activity: Activity[]
  createdAt: string
  updatedAt: string
}

export interface BoardSummary {
  id: string
  name: string
  description: string
  accent: string
  role: BoardRole
  cardCount: number
  memberCount: number
  updatedAt: string
}

export interface Me extends UserSummary {}

export interface DemoUser extends UserSummary {}

export interface BoardEvent<T = unknown> {
  type: string
  boardId: string
  version: number
  operationId: string | null
  data: T
  activity: Activity | null
  actor: UserSummary | null
}

export interface Presence {
  boardId: string
  users: UserSummary[]
}

export interface CardMovedData {
  cardId: string
  fromColumnId: string
  toColumnId: string
  index: number
  card: Card
  sourceOrder: string[]
  targetOrder: string[]
}

export interface CardDeletedData {
  cardId: string
  columnId: string
  title: string
  columnOrder: string[]
}

export interface ColumnDeletedData {
  columnId: string
}

export interface BoardDeletedData {
  boardId: string
}

export interface CardDraft {
  title: string
  description: string
  priority: CardPriority
  labels: string[]
  assigneeId: string | null
  dueDate: string | null
}

export interface MoveCardInput {
  boardId: string
  cardId: string
  toColumnId: string
  index: number
  expectedVersion: number
  operationId: string
}

export type AgentRunTrigger = 'Manual' | 'Schedule'
export type AgentRunStatus = 'Proposed' | 'Applied' | 'Failed'
export type AgentActionStatus = 'Proposed' | 'Applied' | 'Skipped'

export interface AgentSettings {
  autoRunEnabled: boolean
  autoAssignHighPriority: boolean
  enforceWipLimits: boolean
  flagStaleCards: boolean
  staleDays: number
  maxActionsPerRun: number
  updatedAt: string | null
}

export interface AgentSettingsInput {
  autoRunEnabled: boolean
  autoAssignHighPriority: boolean
  enforceWipLimits: boolean
  flagStaleCards: boolean
  staleDays: number
  maxActionsPerRun: number
}

export interface AgentAction {
  id: string
  sequence: number
  kind: string
  cardId: string | null
  cardTitle: string
  detail: string
  reason: string | null
  status: AgentActionStatus
}

export interface AgentRun {
  id: string
  boardId: string
  trigger: AgentRunTrigger
  status: AgentRunStatus
  dryRun: boolean
  actionsApplied: number
  actionsSkipped: number
  summary: string
  triggeredBy: UserSummary | null
  createdAt: string
  completedAt: string | null
  actions: AgentAction[]
}

export interface AgentState {
  settings: AgentSettings
  runs: AgentRun[]
}
