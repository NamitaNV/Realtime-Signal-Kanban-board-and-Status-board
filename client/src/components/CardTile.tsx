import type { HTMLAttributes } from 'react'
import { CalendarDays, RefreshCw } from 'lucide-react'
import type { Card } from '../lib/types'
import { labelTone } from '../lib/format'
import { dueDateMeta } from '../lib/time'
import { Avatar } from './Avatar'

interface CardTileProps {
  card: Card
  overlay?: boolean
  pending?: boolean
  canDrag?: boolean
  dragProps?: HTMLAttributes<HTMLElement>
  onOpen?: () => void
}

export function CardTile({ card, overlay = false, pending = false, canDrag = false, dragProps, onOpen }: CardTileProps) {
  const due = dueDateMeta(card.dueDate)
  const visibleLabels = card.labels.slice(0, 3)
  const extraLabels = card.labels.length - visibleLabels.length

  return (
    <article
      {...dragProps}
      className={`kanban-card priority-${card.priority.toLowerCase()} ${overlay ? 'is-overlay' : ''} ${
        canDrag ? 'can-drag' : ''
      }`}
      onClick={(event) => {
        if (!overlay) {
          event.stopPropagation()
          onOpen?.()
        }
      }}
    >
      <div className="card-topline">
        <span className={`priority-pill priority-${card.priority.toLowerCase()}`}>
          <i />
          {card.priority}
        </span>
        {pending && (
          <span className="card-pending" title="Syncing with the board">
            <RefreshCw size={13} className="spin" />
          </span>
        )}
      </div>

      <h3>{card.title}</h3>

      {card.description && <p className="card-description">{card.description}</p>}

      {card.labels.length > 0 && (
        <div className="card-labels">
          {visibleLabels.map((label) => (
            <span key={label} className={`label-chip label-${labelTone(label)}`}>
              {label}
            </span>
          ))}
          {extraLabels > 0 && <span className="label-chip label-more">+{extraLabels}</span>}
        </div>
      )}

      <footer className="card-footer">
        <div className="card-meta">
          {due && (
            <span className={`due-date due-${due.tone}`}>
              <CalendarDays size={13} />
              {due.label}
            </span>
          )}
        </div>
        {card.assignee ? (
          <Avatar user={card.assignee} size={26} className="card-assignee" />
        ) : (
          <span className="card-unassigned" title="Unassigned">—</span>
        )}
      </footer>
    </article>
  )
}
