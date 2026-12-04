import type {
  Activity,
  AgentRun,
  AgentSettings,
  AgentSettingsInput,
  AgentState,
  BoardColumn,
  BoardRole,
  BoardSnapshot,
  BoardSummary,
  Card,
  CardDraft,
  DemoUser,
  Me,
  Member,
} from './types'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
    ...init,
  })

  if (!response.ok) {
    let message = 'Something went wrong. Please try again.'
    try {
      const body = (await response.json()) as { error?: string; title?: string }
      message = body.error ?? body.title ?? message
    } catch {
      // Keep the generic message when the server doesn't return JSON.
    }
    throw new ApiError(response.status, message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
})

export const api = {
  demoUsers: () => request<DemoUser[]>('/auth/demo-users'),

  me: () => request<Me>('/auth/me'),

  login: (email: string, password: string) =>
    request<Me>('/auth/login', json({ email, password })),

  logout: () => request<void>('/auth/logout', { method: 'POST' }),

  boards: () => request<BoardSummary[]>('/boards'),

  board: (boardId: string) => request<BoardSnapshot>(`/boards/${boardId}`),

  activity: (boardId: string, before?: string, limit = 30) => {
    const search = new URLSearchParams({ limit: String(limit) })
    if (before) search.set('before', before)
    return request<Activity[]>(`/boards/${boardId}/activity?${search}`)
  },

  createBoard: (name: string, description: string, accent: string) =>
    request<BoardSummary>('/boards', json({ name, description, accent })),

  updateBoard: (boardId: string, name: string, description: string, accent: string) =>
    request<BoardSnapshot>(`/boards/${boardId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name, description, accent }),
    }),

  deleteBoard: (boardId: string) =>
    request<void>(`/boards/${boardId}`, { method: 'DELETE' }),

  createColumn: (
    boardId: string,
    title: string,
    accent: string,
    writeRole: BoardRole,
    wipLimit: number | null,
  ) =>
    request<BoardColumn>(`/boards/${boardId}/columns`, json({ title, accent, writeRole, wipLimit })),

  updateColumn: (
    boardId: string,
    columnId: string,
    title: string,
    accent: string,
    writeRole: BoardRole,
    wipLimit: number | null,
  ) =>
    request<BoardColumn>(`/boards/${boardId}/columns/${columnId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title, accent, writeRole, wipLimit }),
    }),

  deleteColumn: (boardId: string, columnId: string) =>
    request<void>(`/boards/${boardId}/columns/${columnId}`, { method: 'DELETE' }),

  createCard: (
    boardId: string,
    columnId: string,
    title: string,
    operationId: string,
    draft?: Partial<CardDraft>,
  ) =>
    request<Card>(`/boards/${boardId}/cards`, {
      method: 'POST',
      body: JSON.stringify({
        columnId,
        title,
        description: draft?.description ?? '',
        priority: draft?.priority ?? 'Medium',
        labels: draft?.labels ?? [],
        assigneeId: draft?.assigneeId ?? null,
        dueDate: draft?.dueDate ?? null,
        operationId,
      }),
    }),

  updateCard: (boardId: string, cardId: string, draft: CardDraft, operationId: string) =>
    request<Card>(`/boards/${boardId}/cards/${cardId}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...draft, operationId }),
    }),

  deleteCard: (boardId: string, cardId: string) =>
    request<void>(`/boards/${boardId}/cards/${cardId}`, { method: 'DELETE' }),

  addMember: (boardId: string, email: string, role: BoardRole) =>
    request<Member>(`/boards/${boardId}/members`, json({ email, role })),

  updateMember: (boardId: string, memberId: string, role: BoardRole) =>
    request<Member>(`/boards/${boardId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  removeMember: (boardId: string, memberId: string) =>
    request<void>(`/boards/${boardId}/members/${memberId}`, { method: 'DELETE' }),

  agentState: (boardId: string) => request<AgentState>(`/boards/${boardId}/agent`),

  updateAgentSettings: (boardId: string, settings: AgentSettingsInput) =>
    request<AgentSettings>(`/boards/${boardId}/agent/settings`, {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  runAgent: (boardId: string, dryRun: boolean) =>
    request<AgentRun>(`/boards/${boardId}/agent/run`, json({ dryRun })),
}
