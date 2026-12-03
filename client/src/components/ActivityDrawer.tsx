import { useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRightLeft,
  CircleDot,
  Columns3,
  LoaderCircle,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import type { Activity, BoardSnapshot } from '../lib/types'
import { activityDayKey, activityDayLabel, relativeTime } from '../lib/time'
import { Avatar } from './Avatar'

interface ActivityDrawerProps {
  board: BoardSnapshot
  open: boolean
  loadingMore: boolean
  onClose: () => void
  onOpenCard: (cardId: string) => void
  onLoadMore: () => void
}

function ActivityIcon({ type }: { type: string }) {
  const size = 14
  if (type === 'card.created') return <Plus size={size} />
  if (type === 'card.moved') return <ArrowRightLeft size={size} />
  if (type === 'card.updated') return <Pencil size={size} />
  if (type === 'card.deleted') return <Trash2 size={size} />
  if (type.startsWith('column.')) return <Columns3 size={size} />
  if (type.startsWith('member.')) return <UserPlus size={size} />
  if (type.startsWith('board.')) return <ShieldCheck size={size} />
  return <CircleDot size={size} />
}

export function ActivityDrawer({
  board,
  open,
  loadingMore,
  onClose,
  onOpenCard,
  onLoadMore,
}: ActivityDrawerProps) {
  useEffect(() => {
    if (!open) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  const groups = useMemo(() => {
    const result: { key: string; label: string; items: Activity[] }[] = []
    for (const item of board.activity) {
      const key = activityDayKey(item.createdAt)
      const last = result[result.length - 1]
      if (last?.key === key) {
        last.items.push(item)
      } else {
        result.push({ key, label: activityDayLabel(item.createdAt), items: [item] })
      }
    }
    return result
  }, [board.activity])

  if (!open) return null

  return createPortal(
    <div
      className="drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside className="activity-drawer" role="dialog" aria-modal="true" aria-label="Board activity">
        <header className="drawer-header">
          <div>
            <h2>Activity</h2>
            <p>
              <span className="live-pulse" /> Live history for this board
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close activity">
            <X size={18} />
          </button>
        </header>

        <div className="activity-list">
          {groups.map((group) => (
            <section key={group.key} className="activity-group">
              <h3>{group.label}</h3>
              {group.items.map((item) => (
                <article key={item.id} className="activity-item">
                  <Avatar user={item.actor} size={30} />
                  <div className="activity-copy">
                    <p>
                      <strong>{item.actor.name}</strong> {item.text}
                    </p>
                    <div className="activity-meta">
                      <span>{relativeTime(item.createdAt)}</span>
                      {item.cardTitle && (
                        <button
                          type="button"
                          className="activity-card-link"
                          onClick={() => {
                            if (item.cardId) {
                              onOpenCard(item.cardId)
                              onClose()
                            }
                          }}
                          disabled={!item.cardId}
                          title={item.cardId ? 'Open card' : 'This historical card is not available'}
                        >
                          {item.cardTitle}
                        </button>
                      )}
                    </div>
                  </div>
                  <span className={`activity-icon activity-${item.type.split('.')[0]}`}>
                    <ActivityIcon type={item.type} />
                  </span>
                </article>
              ))}
            </section>
          ))}

          {board.activity.length === 0 && (
            <div className="activity-empty">
              <CircleDot size={22} />
              <span>No activity yet.</span>
              <small>Cards and status changes will appear here as they happen.</small>
            </div>
          )}

          {board.activity.length >= 30 && (
            <button type="button" className="load-more-button" onClick={onLoadMore} disabled={loadingMore}>
              {loadingMore && <LoaderCircle size={14} className="spin" />}
              {loadingMore ? 'Loading activity…' : 'Load earlier activity'}
            </button>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  )
}
