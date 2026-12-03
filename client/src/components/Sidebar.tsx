import { LayoutGrid, LogOut, Plus, X } from 'lucide-react'
import type { BoardRole, BoardSummary, Me } from '../lib/types'
import { Avatar } from './Avatar'
import { Logo } from './Logo'

interface SidebarProps {
  boards: BoardSummary[]
  selectedBoardId: string | null
  user: Me
  open: boolean
  onClose: () => void
  onSelect: (boardId: string) => void
  onCreateBoard: () => void
  onLogout: () => void
}

const ROLE_SHORT: Record<BoardRole, string> = {
  Owner: 'Owner',
  Admin: 'Admin',
  Member: 'Member',
  Viewer: 'Viewer',
}

export function Sidebar({
  boards,
  selectedBoardId,
  user,
  open,
  onClose,
  onSelect,
  onCreateBoard,
  onLogout,
}: SidebarProps) {
  return (
    <>
      <div className={`sidebar-backdrop ${open ? 'open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-top">
          <Logo />
          <button type="button" className="icon-button sidebar-close" onClick={onClose} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <div className="workspace-switcher">
          <span className="workspace-mark">AC</span>
          <span className="workspace-copy">
            <strong>Acme Studio</strong>
            <span>Demo workspace</span>
          </span>
          <span className="workspace-live"><i /> Live</span>
        </div>

        <nav className="sidebar-nav" aria-label="Boards">
          <div className="sidebar-section-head">
            <span>
              <LayoutGrid size={14} /> Boards
            </span>
            <span className="sidebar-count">{boards.length}</span>
          </div>

          <div className="board-list">
            {boards.map((board) => (
              <button
                key={board.id}
                type="button"
                className={`board-link ${selectedBoardId === board.id ? 'active' : ''}`}
                onClick={() => onSelect(board.id)}
              >
                <span
                  className="board-link-icon"
                  style={{ backgroundColor: `${board.accent}20`, color: board.accent }}
                >
                  {board.name.charAt(0).toUpperCase()}
                </span>
                <span className="board-link-copy">
                  <strong>{board.name}</strong>
                  <span>
                    {board.cardCount} {board.cardCount === 1 ? 'card' : 'cards'} · {board.memberCount}{' '}
                    {board.memberCount === 1 ? 'member' : 'members'}
                  </span>
                </span>
                {board.role !== 'Member' && (
                  <span className={`sidebar-role role-${board.role.toLowerCase()}`}>
                    {ROLE_SHORT[board.role]}
                  </span>
                )}
              </button>
            ))}

            {boards.length === 0 && (
              <div className="sidebar-empty">
                <span>No boards yet.</span>
                <small>Create your first board to get started.</small>
              </div>
            )}
          </div>

          <button type="button" className="new-board-button" onClick={onCreateBoard}>
            <Plus size={15} /> New board
          </button>
        </nav>

        <div className="sidebar-tip">
          <span className="tip-mark">✦</span>
          <p>
            <strong>Try it live.</strong> Open this board in another tab and drag a card.
          </p>
        </div>

        <div className="sidebar-user">
          <Avatar user={user} size={36} online />
          <span className="sidebar-user-copy">
            <strong>{user.name}</strong>
            <span>{user.title}</span>
          </span>
          <button type="button" className="icon-button sidebar-logout" onClick={onLogout} aria-label="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </aside>
    </>
  )
}
