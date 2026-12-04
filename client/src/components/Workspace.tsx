import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Columns3,
  History,
  Info,
  LoaderCircle,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { api, ApiError } from '../lib/api'
import type {
  AgentRun,
  AgentSettings,
  AgentSettingsInput,
  BoardEvent,
  BoardRole,
  BoardSnapshot,
  BoardSummary,
  CardDraft,
  ConnectionStatus,
  Me,
  UserSummary,
} from '../lib/types'
import { applyBoardEvent, findCard, moveCardLocally, removeCardLocally, totalCards, upsertCard } from '../lib/boardEvents'
import { canWriteColumn, makeId, ROLE_LABELS } from '../lib/permissions'
import { boardInitial } from '../lib/format'
import { relativeTime } from '../lib/time'
import { useBoardRealtime } from '../hooks/useBoardRealtime'
import { AgentPanel } from '../components/AgentPanel'
import { AvatarStack } from '../components/Avatar'
import { ActivityDrawer } from '../components/ActivityDrawer'
import { BoardSettings } from '../components/BoardSettings'
import { BoardView } from '../components/BoardView'
import { CardModal } from '../components/CardModal'
import { CreateBoardModal } from '../components/CreateBoardModal'
import { LogoMark } from '../components/Logo'
import { Sidebar } from '../components/Sidebar'

type SettingsTab = 'general' | 'columns' | 'members'
type ToastTone = 'success' | 'error' | 'info'

interface Toast {
  id: string
  message: string
  tone: ToastTone
}

interface WorkspaceProps {
  user: Me
  onSessionExpired: () => void
  onLogout: () => void
}

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const config: Record<ConnectionStatus, { label: string; title: string }> = {
    online: { label: 'Live', title: 'Connected to the real-time board hub' },
    connecting: { label: 'Connecting', title: 'Opening the real-time connection' },
    reconnecting: { label: 'Reconnecting', title: 'The connection dropped — reconnecting' },
    offline: { label: 'Offline', title: 'Real-time connection is offline' },
  }
  const { label, title } = config[status]

  return (
    <span className={`connection-badge connection-${status}`} title={title}>
      {status === 'online' ? (
        <Wifi size={14} />
      ) : status === 'offline' ? (
        <WifiOff size={14} />
      ) : (
        <LoaderCircle size={14} className="spin" />
      )}
      <span>{label}</span>
    </span>
  )
}

function initialBoardId(): string | null {
  const fromUrl = new URLSearchParams(window.location.search).get('board')
  return fromUrl ?? window.localStorage.getItem('flowboard.board')
}

export function Workspace({ user, onSessionExpired, onLogout }: WorkspaceProps) {
  const [boards, setBoards] = useState<BoardSummary[]>([])
  const [boardsLoaded, setBoardsLoaded] = useState(false)
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(initialBoardId)
  const [board, setBoard] = useState<BoardSnapshot | null>(null)
  const [boardLoading, setBoardLoading] = useState(false)
  const [presence, setPresence] = useState<UserSummary[]>([])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const [agentOpen, setAgentOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  const [focusColumnId, setFocusColumnId] = useState<string | null>(null)
  const [createBoardOpen, setCreateBoardOpen] = useState(false)
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [myCardsOnly, setMyCardsOnly] = useState(false)
  const [loadingActivity, setLoadingActivity] = useState(false)
  const [pendingCardIds, setPendingCardIds] = useState<Set<string>>(new Set())
  const [toasts, setToasts] = useState<Toast[]>([])

  const boardsRef = useRef(boards)
  boardsRef.current = boards
  const selectedRef = useRef(selectedBoardId)
  selectedRef.current = selectedBoardId
  const boardRef = useRef(board)
  boardRef.current = board
  const pendingOpsRef = useRef(new Map<string, string>())
  const searchRef = useRef<HTMLInputElement>(null)

  const pushToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = makeId()
    setToasts((current) => [...current.slice(-3), { id, message, tone }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 4_600)
  }, [])

  const reportError = useCallback(
    (caught: unknown, fallback: string) => {
      if (caught instanceof ApiError && caught.status === 401) {
        onSessionExpired()
        return
      }
      const message = caught instanceof Error ? caught.message : fallback
      pushToast(message, 'error')
    },
    [onSessionExpired, pushToast],
  )

  const updateUrl = useCallback((boardId: string | null) => {
    const next = boardId ? `${window.location.pathname}?board=${boardId}` : window.location.pathname
    window.history.replaceState(null, '', next)
    if (boardId) window.localStorage.setItem('flowboard.board', boardId)
    else window.localStorage.removeItem('flowboard.board')
  }, [])

  useEffect(() => {
    let cancelled = false

    api
      .boards()
      .then((list) => {
        if (cancelled) return
        const preferred = selectedRef.current
        const next = list.find((item) => item.id === preferred)?.id ?? list[0]?.id ?? null
        setBoards(list)
        setSelectedBoardId(next)
        setBoardsLoaded(true)
        if (next) {
          window.localStorage.setItem('flowboard.board', next)
          window.history.replaceState(null, '', `${window.location.pathname}?board=${next}`)
        } else {
          window.localStorage.removeItem('flowboard.board')
          window.history.replaceState(null, '', window.location.pathname)
        }
      })
      .catch((caught) => {
        if (cancelled) return
        reportError(caught, 'Could not load your boards.')
        setBoardsLoaded(true)
      })

    return () => {
      cancelled = true
    }
  }, [reportError])

  useEffect(() => {
    if (!boardsLoaded || !selectedBoardId) {
      if (boardsLoaded && !selectedBoardId) setBoard(null)
      return
    }

    let cancelled = false
    setBoardLoading(true)
    setBoard(null)
    setPresence([])
    setSelectedCardId(null)
    setSettingsOpen(false)
    setActivityOpen(false)
    setAgentOpen(false)
    setSearch('')
    pendingOpsRef.current.clear()
    setPendingCardIds(new Set())

    api
      .board(selectedBoardId)
      .then((snapshot) => {
        if (cancelled) return
        setBoard(snapshot)
      })
      .catch((caught) => {
        if (cancelled) return
        reportError(caught, 'Could not load this board.')
        setBoard(null)
      })
      .finally(() => {
        if (!cancelled) setBoardLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [boardsLoaded, selectedBoardId, reportError])

  useEffect(() => {
    if (board) {
      document.title = `${board.name} · Flowboard`
    } else {
      document.title = 'Flowboard · Real-time team kanban'
    }
  }, [board?.name])

  useEffect(() => {
    if (!board) return
    const cardCount = totalCards(board)
    setBoards((current) => {
      let changed = false
      const next = current.map((item) => {
        if (item.id !== board.id) return item
        if (
          item.name === board.name &&
          item.description === board.description &&
          item.accent === board.accent &&
          item.cardCount === cardCount &&
          item.memberCount === board.members.length
        ) {
          return item
        }
        changed = true
        return {
          ...item,
          name: board.name,
          description: board.description,
          accent: board.accent,
          cardCount,
          memberCount: board.members.length,
          updatedAt: board.updatedAt,
        }
      })
      return changed ? next : current
    })
  }, [board])

  useEffect(() => {
    if (board && !board.permissions.canManageColumns) {
      setSettingsOpen(false)
    }
  }, [board?.permissions.canManageColumns])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  const selectBoard = useCallback(
    (boardId: string) => {
      setSidebarOpen(false)
      setSelectedBoardId(boardId)
      setSettingsOpen(false)
      setActivityOpen(false)
      setAgentOpen(false)
      setSelectedCardId(null)
      updateUrl(boardId)
    },
    [updateUrl],
  )

  const refreshBoard = useCallback(
    async (boardId?: string) => {
      const id = boardId ?? selectedRef.current
      if (!id) return
      try {
        const snapshot = await api.board(id)
        setBoard((current) => {
          if (!current || current.id !== snapshot.id) return current
          return snapshot.version >= current.version ? snapshot : current
        })
      } catch (caught) {
        reportError(caught, 'Could not refresh the board.')
      }
    },
    [reportError],
  )

  const markPending = useCallback((operationId: string, cardId: string) => {
    pendingOpsRef.current.set(operationId, cardId)
    setPendingCardIds(new Set(pendingOpsRef.current.values()))
  }, [])

  const clearPending = useCallback((operationId: string) => {
    if (!pendingOpsRef.current.has(operationId)) return
    pendingOpsRef.current.delete(operationId)
    setPendingCardIds(new Set(pendingOpsRef.current.values()))
  }, [])

  const handleRemovedBoard = useCallback(
    (boardId: string, message: string) => {
      const currentBoards = boardsRef.current
      if (!currentBoards.some((item) => item.id === boardId)) return

      const remaining = currentBoards.filter((item) => item.id !== boardId)
      setBoards(remaining)
      setSettingsOpen(false)
      setActivityOpen(false)
      setSelectedCardId(null)

      if (selectedRef.current === boardId) {
        setBoard(null)
        const next = remaining[0]?.id ?? null
        setSelectedBoardId(next)
        updateUrl(next)
      }

      pushToast(message, 'info')
    },
    [pushToast, updateUrl],
  )

  const handleLiveEvent = useCallback(
    (event: BoardEvent) => {
      if (event.type === 'board.deleted') {
        handleRemovedBoard(event.boardId, 'This board was deleted by its owner.')
        return
      }

      if (
        event.type === 'member.removed' &&
        (event.data as { userId: string }).userId === user.id
      ) {
        handleRemovedBoard(event.boardId, 'You were removed from this board.')
        return
      }

      if (event.operationId) clearPending(event.operationId)
      setBoard((current) => applyBoardEvent(current, event, user.id))
    },
    [clearPending, handleRemovedBoard, user.id],
  )

  const { status, moveCard: sendMove } = useBoardRealtime(board?.id ?? null, {
    onEvent: handleLiveEvent,
    onPresence: setPresence,
    onReconnected: () => {
      pendingOpsRef.current.clear()
      setPendingCardIds(new Set())
      return refreshBoard()
    },
  })

  const handleMoveCard = useCallback(
    async (cardId: string, toColumnId: string, index: number) => {
      const current = boardRef.current
      if (!current) return
      if (status !== 'online') {
        pushToast('Card moves pause while the live connection is offline.', 'error')
        return
      }

      const located = findCard(current, cardId)
      const target = current.columns.find((column) => column.id === toColumnId)
      if (!located || !target) return

      if (!canWriteColumn(current.role, located.column.writeRole)) {
        pushToast(`Your role can't move cards from ${located.column.title}.`, 'error')
        return
      }
      if (!canWriteColumn(current.role, target.writeRole)) {
        pushToast(`${target.title} is restricted to board admins.`, 'error')
        return
      }
      if (
        located.column.id !== target.id &&
        target.wipLimit !== null &&
        target.cards.filter((card) => card.id !== cardId).length >= target.wipLimit
      ) {
        pushToast(`${target.title} is at its WIP limit of ${target.wipLimit} cards.`, 'error')
        return
      }

      const operationId = makeId()
      setBoard((previous) =>
        previous ? moveCardLocally(previous, cardId, toColumnId, index) : previous,
      )
      markPending(operationId, cardId)

      try {
        await sendMove({
          boardId: current.id,
          cardId,
          toColumnId,
          index,
          expectedVersion: current.version,
          operationId,
        })
        // If the confirmation event never arrives (for example the socket drops mid-broadcast),
        // stop showing the optimistic spinner and reconcile with the authoritative board.
        window.setTimeout(() => {
          if (!pendingOpsRef.current.has(operationId)) return
          clearPending(operationId)
          void refreshBoard(current.id)
        }, 8_000)
      } catch (caught) {
        clearPending(operationId)
        reportError(caught, 'The card move did not go through.')
        await refreshBoard(current.id)
      }
    },
    [clearPending, markPending, pushToast, refreshBoard, reportError, sendMove, status],
  )

  const handleCreateCard = useCallback(
    async (columnId: string, title: string) => {
      const current = boardRef.current
      if (!current) return
      try {
        const card = await api.createCard(current.id, columnId, title, makeId())
        setBoard((previous) =>
          previous && previous.id === current.id ? upsertCard(previous, card) : previous,
        )
      } catch (caught) {
        reportError(caught, 'Could not add that card.')
        throw caught
      }
    },
    [reportError],
  )

  const handleSaveCard = useCallback(
    async (cardId: string, draft: CardDraft) => {
      const current = boardRef.current
      if (!current) throw new Error('The board is not loaded.')
      const located = findCard(current, cardId)
      if (!located) throw new Error('That card no longer exists.')

      const assignee = draft.assigneeId
        ? current.members.find((member) => member.id === draft.assigneeId) ?? null
        : null
      const optimistic = {
        ...located.card,
        title: draft.title,
        description: draft.description,
        priority: draft.priority,
        labels: draft.labels,
        assignee,
        dueDate: draft.dueDate,
        updatedAt: new Date().toISOString(),
      }

      setBoard((previous) => (previous ? upsertCard(previous, optimistic) : previous))

      try {
        const updated = await api.updateCard(current.id, cardId, draft, makeId())
        setBoard((previous) => (previous ? upsertCard(previous, updated) : previous))
      } catch (caught) {
        reportError(caught, 'Could not save this card.')
        await refreshBoard(current.id)
        throw caught
      }
    },
    [refreshBoard, reportError],
  )

  const handleDeleteCard = useCallback(
    async (cardId: string) => {
      const current = boardRef.current
      if (!current) throw new Error('The board is not loaded.')
      setBoard((previous) => (previous ? removeCardLocally(previous, cardId) : previous))

      try {
        await api.deleteCard(current.id, cardId)
      } catch (caught) {
        reportError(caught, 'Could not delete this card.')
        await refreshBoard(current.id)
        throw caught
      }
    },
    [refreshBoard, reportError],
  )

  const handleLoadActivity = useCallback(async () => {
    const current = boardRef.current
    if (!current || loadingActivity) return
    const oldest = current.activity[current.activity.length - 1]
    if (!oldest) return

    setLoadingActivity(true)
    try {
      const older = await api.activity(current.id, oldest.createdAt, 30)
      setBoard((previous) => {
        if (!previous || previous.id !== current.id) return previous
        const existing = new Set(previous.activity.map((item) => item.id))
        return {
          ...previous,
          activity: [...previous.activity, ...older.filter((item) => !existing.has(item.id))],
        }
      })
    } catch (caught) {
      reportError(caught, 'Could not load earlier activity.')
    } finally {
      setLoadingActivity(false)
    }
  }, [loadingActivity, reportError])

  const handleCreateBoard = useCallback(
    async (name: string, description: string, accent: string) => {
      try {
        const created = await api.createBoard(name, description, accent)
        setBoards((current) => [created, ...current])
        setSelectedBoardId(created.id)
        updateUrl(created.id)
        pushToast('Board created. You are the owner.', 'success')
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) onSessionExpired()
        throw caught
      }
    },
    [onSessionExpired, pushToast, updateUrl],
  )

  const handleUpdateBoard = useCallback(
    async (name: string, description: string, accent: string) => {
      const current = boardRef.current
      if (!current) return
      const snapshot = await api.updateBoard(current.id, name, description, accent)
      setBoard((previous) =>
        previous && previous.id === snapshot.id ? snapshot : previous,
      )
    },
    [],
  )

  const handleCreateColumn = useCallback(
    async (
      input: { title: string; accent: string; writeRole: BoardRole; wipLimit: number | null },
    ) => {
      const current = boardRef.current
      if (!current) return
      await api.createColumn(
        current.id,
        input.title,
        input.accent,
        input.writeRole,
        input.wipLimit,
      )
      await refreshBoard(current.id)
    },
    [refreshBoard],
  )

  const handleUpdateColumn = useCallback(
    async (
      columnId: string,
      input: { title: string; accent: string; writeRole: BoardRole; wipLimit: number | null },
    ) => {
      const current = boardRef.current
      if (!current) return
      await api.updateColumn(
        current.id,
        columnId,
        input.title,
        input.accent,
        input.writeRole,
        input.wipLimit,
      )
      await refreshBoard(current.id)
    },
    [refreshBoard],
  )

  const handleDeleteColumn = useCallback(
    async (columnId: string) => {
      const current = boardRef.current
      if (!current) return
      await api.deleteColumn(current.id, columnId)
      await refreshBoard(current.id)
    },
    [refreshBoard],
  )

  const handleAddMember = useCallback(
    async (email: string, role: BoardRole) => {
      const current = boardRef.current
      if (!current) return
      await api.addMember(current.id, email, role)
      await refreshBoard(current.id)
    },
    [refreshBoard],
  )

  const handleUpdateMember = useCallback(
    async (memberId: string, role: BoardRole) => {
      const current = boardRef.current
      if (!current) return
      await api.updateMember(current.id, memberId, role)
      await refreshBoard(current.id)
    },
    [refreshBoard],
  )

  const handleRemoveMember = useCallback(
    async (memberId: string) => {
      const current = boardRef.current
      if (!current) return
      await api.removeMember(current.id, memberId)
      await refreshBoard(current.id)
    },
    [refreshBoard],
  )

  const handleDeleteBoard = useCallback(async () => {
    const current = boardRef.current
    if (!current) return
    await api.deleteBoard(current.id)
    handleRemovedBoard(current.id, 'Board deleted.')
  }, [handleRemovedBoard])

  const handleRunAgent = useCallback(
    async (dryRun: boolean): Promise<AgentRun> => {
      const current = boardRef.current
      if (!current) throw new Error('The board is not loaded.')
      const run = await api.runAgent(current.id, dryRun)
      if (!dryRun) {
        await refreshBoard(current.id)
      }
      return run
    },
    [refreshBoard],
  )

  const handleSaveAgentSettings = useCallback(
    async (settings: AgentSettingsInput): Promise<AgentSettings> => {
      const current = boardRef.current
      if (!current) throw new Error('The board is not loaded.')
      return api.updateAgentSettings(current.id, settings)
    },
    [],
  )

  const openColumnSettings = useCallback((columnId?: string) => {
    setSettingsTab('columns')
    setFocusColumnId(columnId ?? null)
    setSettingsOpen(true)
  }, [])

  const onlineUsers = useMemo(
    () => [...presence].sort((a, b) => a.name.localeCompare(b.name)),
    [presence],
  )

  const selectedCard = useMemo(() => {
    if (!board || !selectedCardId) return null
    return findCard(board, selectedCardId)?.card ?? null
  }, [board, selectedCardId])

  const cardCount = board ? totalCards(board) : 0
  const canManageBoard = Boolean(board?.permissions.canManageColumns)
  const filterActive = search.trim().length > 0 || myCardsOnly

  return (
    <div className="workspace">
      <Sidebar
        boards={boards}
        selectedBoardId={selectedBoardId}
        user={user}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelect={selectBoard}
        onCreateBoard={() => setCreateBoardOpen(true)}
        onLogout={onLogout}
      />

      <main className="workspace-main">
        {board ? (
          <>
            <header className="board-topbar">
              <div className="board-topbar-left">
                <button
                  type="button"
                  className="icon-button mobile-menu"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Open boards menu"
                >
                  <Menu size={20} />
                </button>
                <span
                  className="board-avatar"
                  style={{ backgroundColor: `${board.accent}18`, color: board.accent }}
                >
                  {boardInitial(board.name)}
                </span>
                <div className="board-heading">
                  <div className="board-title-row">
                    <h1>{board.name}</h1>
                    <span className={`role-chip role-${board.role.toLowerCase()}`}>
                      <ShieldCheck size={12} />
                      {ROLE_LABELS[board.role]}
                    </span>
                  </div>
                  <p>{board.description || 'A shared space for the work that matters.'}</p>
                </div>
              </div>

              <div className="board-topbar-actions">
                <label className="search-box">
                  <Search size={15} />
                  <input
                    ref={searchRef}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search cards…"
                    aria-label="Search cards"
                  />
                  {search ? (
                    <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
                      <X size={14} />
                    </button>
                  ) : (
                    <kbd>Ctrl K</kbd>
                  )}
                </label>

                <span className="presence-summary" title={`${onlineUsers.length} online`}>
                  <AvatarStack users={onlineUsers} max={3} size={27} />
                  <span>{onlineUsers.length} online</span>
                </span>

                <ConnectionBadge status={status} />

                <button
                  type="button"
                  className={`button button-ghost activity-button ${activityOpen ? 'is-active' : ''}`}
                  onClick={() => setActivityOpen(true)}
                >
                  <History size={16} />
                  <span>Activity</span>
                  <i className="live-dot" />
                </button>

                {canManageBoard && (
                  <button
                    type="button"
                    className="button button-ghost agent-button"
                    onClick={() => setAgentOpen(true)}
                    title="Open the board agent"
                  >
                    <Sparkles size={16} />
                    <span>Agent</span>
                  </button>
                )}

                {canManageBoard && (
                  <button
                    type="button"
                    className="icon-button bordered"
                    onClick={() => {
                      setSettingsTab('general')
                      setSettingsOpen(true)
                    }}
                    title="Board settings"
                    aria-label="Board settings"
                  >
                    <Settings2 size={18} />
                  </button>
                )}
              </div>
            </header>

            <div className="board-toolbar">
              <div className="toolbar-left">
                <div className="view-switch" role="group" aria-label="Card filter">
                  <button
                    type="button"
                    className={!myCardsOnly ? 'active' : ''}
                    onClick={() => setMyCardsOnly(false)}
                  >
                    All cards
                  </button>
                    <button
                      type="button"
                      className={myCardsOnly ? 'active' : ''}
                      onClick={() => setMyCardsOnly(true)}
                    >
                      <UserRound size={13} /> My cards
                    </button>
                  </div>
                <span className="toolbar-count">
                  {cardCount} {cardCount === 1 ? 'card' : 'cards'} · {board.members.length}{' '}
                  {board.members.length === 1 ? 'member' : 'members'}
                </span>
                {pendingCardIds.size > 0 && (
                  <span className="sync-note">
                    <LoaderCircle size={13} className="spin" /> syncing move
                  </span>
                )}
                {filterActive && (
                  <button
                    type="button"
                    className="text-button clear-filter"
                    onClick={() => {
                      setSearch('')
                      setMyCardsOnly(false)
                    }}
                  >
                    Clear filter
                  </button>
                )}
              </div>

              <div className="toolbar-right">
                {board.role === 'Viewer' && (
                  <span className="view-only-chip">
                    <ShieldCheck size={13} /> View-only access
                  </span>
                )}
                <span className="updated-label" title={new Date(board.updatedAt).toLocaleString()}>
                  Updated {relativeTime(board.updatedAt)}
                </span>
                {canManageBoard && (
                  <button type="button" className="button button-ghost button-small" onClick={() => openColumnSettings()}>
                    <Columns3 size={15} /> Columns
                  </button>
                )}
              </div>
            </div>

            <BoardView
              board={board}
              userId={user.id}
              search={search}
              myCardsOnly={myCardsOnly}
              live={status === 'online'}
              syncing={pendingCardIds.size > 0}
              pendingCardIds={pendingCardIds}
              onOpenCard={setSelectedCardId}
              onCreateCard={handleCreateCard}
              onMoveCard={handleMoveCard}
              onOpenColumnSettings={openColumnSettings}
              onAddColumn={() => openColumnSettings()}
            />
          </>
        ) : boardLoading || !boardsLoaded ? (
          <BoardSkeleton />
        ) : (
          <EmptyWorkspace
            hasBoards={boards.length > 0}
            onCreateBoard={() => setCreateBoardOpen(true)}
            onOpenBoard={() => {
              const first = boards[0]
              if (first) selectBoard(first.id)
            }}
          />
        )}
      </main>

      {board && selectedCard && (
        <CardModal
          board={board}
          card={selectedCard}
          onClose={() => setSelectedCardId(null)}
          onSave={handleSaveCard}
          onDelete={handleDeleteCard}
          onMoveCard={(cardId, toColumnId, index) => {
            void handleMoveCard(cardId, toColumnId, index)
          }}
        />
      )}

      {board && activityOpen && (
        <ActivityDrawer
          board={board}
          open={activityOpen}
          loadingMore={loadingActivity}
          onClose={() => setActivityOpen(false)}
          onOpenCard={setSelectedCardId}
          onLoadMore={() => void handleLoadActivity()}
        />
      )}

      {board && settingsOpen && canManageBoard && (
        <BoardSettings
          board={board}
          currentUserId={user.id}
          defaultTab={settingsTab}
          focusColumnId={focusColumnId}
          onClose={() => setSettingsOpen(false)}
          onUpdateBoard={handleUpdateBoard}
          onCreateColumn={handleCreateColumn}
          onUpdateColumn={handleUpdateColumn}
          onDeleteColumn={handleDeleteColumn}
          onAddMember={handleAddMember}
          onUpdateMember={handleUpdateMember}
          onRemoveMember={handleRemoveMember}
          onDeleteBoard={handleDeleteBoard}
        />
      )}

      {board && agentOpen && canManageBoard && (
        <AgentPanel
          boardId={board.id}
          onClose={() => setAgentOpen(false)}
          onOpenCard={(cardId) => {
            setAgentOpen(false)
            setSelectedCardId(cardId)
          }}
          onRun={handleRunAgent}
          onSaveSettings={handleSaveAgentSettings}
        />
      )}

      {createBoardOpen && (
        <CreateBoardModal
          onClose={() => setCreateBoardOpen(false)}
          onCreate={handleCreateBoard}
        />
      )}

      <div className="toast-viewport" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            {toast.tone === 'success' ? (
              <CheckCircle2 size={17} />
            ) : toast.tone === 'error' ? (
              <AlertCircle size={17} />
            ) : (
              <Info size={17} />
            )}
            <span>{toast.message}</span>
            <button
              type="button"
              className="toast-dismiss"
              onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function BoardSkeleton() {
  return (
    <div className="board-skeleton" aria-label="Loading board" aria-busy="true">
      <div className="skeleton-topbar">
        <span className="skeleton skeleton-icon" />
        <div>
          <span className="skeleton skeleton-line wide" />
          <span className="skeleton skeleton-line" />
        </div>
      </div>
      <div className="skeleton-columns">
        {Array.from({ length: 4 }).map((_, columnIndex) => (
          <div className="skeleton-column" key={columnIndex}>
            <span className="skeleton skeleton-line" />
            {Array.from({ length: 3 - (columnIndex % 2) }).map((__, cardIndex) => (
              <span className="skeleton skeleton-card" key={cardIndex} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function EmptyWorkspace({
  hasBoards,
  onCreateBoard,
  onOpenBoard,
}: {
  hasBoards: boolean
  onCreateBoard: () => void
  onOpenBoard: () => void
}) {
  return (
    <div className="empty-workspace">
      <div className="empty-workspace-brand">
        <LogoMark size={38} />
        <span className="empty-live"><i /> Live workspace</span>
      </div>
      <h1>{hasBoards ? 'Pick up where your team left off.' : 'Your next launch starts here.'}</h1>
      <p>
        {hasBoards
          ? 'Open a board to see cards, live presence and activity from your team.'
          : 'Create a board, invite a teammate, and watch every card move land instantly across tabs.'}
      </p>
      <div className="empty-workspace-actions">
        {hasBoards ? (
          <button type="button" className="button button-primary button-large" onClick={onOpenBoard}>
            <Columns3 size={17} /> Open a board
          </button>
        ) : (
          <button type="button" className="button button-primary button-large" onClick={onCreateBoard}>
            <Plus size={17} /> Create your first board
          </button>
        )}
      </div>
      <div className="empty-feature-strip">
        <span><Wifi size={14} /> SignalR live sync</span>
        <span><ShieldCheck size={14} /> Board & column roles</span>
        <span><History size={14} /> Activity history</span>
      </div>
    </div>
  )
}
