import { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleDot,
  Flag,
  LoaderCircle,
  LockKeyhole,
  Tag,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import type { BoardSnapshot, Card, CardDraft, CardPriority } from '../lib/types'
import { canWriteColumn } from '../lib/permissions'
import { dateInputToIso, dateInputValue, fullDateTime } from '../lib/time'
import { labelTone } from '../lib/format'
import { Avatar } from './Avatar'
import { Modal } from './Modal'

const PRIORITIES: { value: CardPriority; label: string }[] = [
  { value: 'Low', label: 'Low' },
  { value: 'Medium', label: 'Medium' },
  { value: 'High', label: 'High' },
  { value: 'Urgent', label: 'Urgent' },
]

interface CardModalProps {
  board: BoardSnapshot
  card: Card
  onClose: () => void
  onSave: (cardId: string, draft: CardDraft) => Promise<void>
  onDelete: (cardId: string) => Promise<void>
  onMoveCard: (cardId: string, toColumnId: string, index: number) => void
}

export function CardModal({ board, card, onClose, onSave, onDelete, onMoveCard }: CardModalProps) {
  const column = board.columns.find((candidate) => candidate.id === card.columnId)
  const canWrite = Boolean(column && canWriteColumn(board.role, column.writeRole))

  const [title, setTitle] = useState(card.title)
  const [description, setDescription] = useState(card.description)
  const [priority, setPriority] = useState<CardPriority>(card.priority)
  const [assigneeId, setAssigneeId] = useState(card.assignee?.id ?? '')
  const [dueDate, setDueDate] = useState(dateInputValue(card.dueDate))
  const [labels, setLabels] = useState<string[]>(card.labels)
  const [labelInput, setLabelInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setTitle(card.title)
    setDescription(card.description)
    setPriority(card.priority)
    setAssigneeId(card.assignee?.id ?? '')
    setDueDate(dateInputValue(card.dueDate))
    setLabels(card.labels)
    setError(null)
    setConfirmDelete(false)
  }, [card.id, card.title, card.description, card.priority, card.assignee?.id, card.dueDate, card.labels])

  const dirty = useMemo(() => {
    const originalAssignee = card.assignee?.id ?? ''
    return (
      title.trim() !== card.title ||
      description !== card.description ||
      priority !== card.priority ||
      assigneeId !== originalAssignee ||
      dateInputValue(card.dueDate) !== dueDate ||
      labels.join('|') !== card.labels.join('|')
    )
  }, [assigneeId, card, description, dueDate, labels, priority, title])

  const addLabel = () => {
    const additions = labelInput
      .split(',')
      .map((label) => label.trim())
      .filter(Boolean)
    if (!additions.length) return
    setLabels((current) => {
      const next = [...current]
      for (const label of additions) {
        if (!next.some((existing) => existing.toLowerCase() === label.toLowerCase())) {
          next.push(label)
        }
      }
      return next.slice(0, 6)
    })
    setLabelInput('')
  }

  const removeLabel = (label: string) => {
    setLabels((current) => current.filter((item) => item !== label))
  }

  const handleSave = async () => {
    if (!title.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      await onSave(card.id, {
        title: title.trim(),
        description: description.trim(),
        priority,
        labels,
        assigneeId: assigneeId || null,
        dueDate: dateInputToIso(dueDate),
      })
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save this card.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }

    setDeleting(true)
    setError(null)
    try {
      await onDelete(card.id)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete this card.')
      setDeleting(false)
    }
  }

  const handleColumnChange = (columnId: string) => {
    if (columnId === card.columnId) return
    const target = board.columns.find((candidate) => candidate.id === columnId)
    if (!target) return
    onMoveCard(card.id, columnId, target.cards.filter((item) => item.id !== card.id).length)
  }

  return (
    <Modal
      title={canWrite ? 'Card details' : 'Card details · view only'}
      subtitle={column ? `In ${column.title}` : undefined}
      onClose={onClose}
      width="large"
      className="card-modal"
      footer={
        <div className="card-modal-footer">
          <div className="card-audit">
            <Avatar user={card.createdBy} size={24} />
            <span>
              Created by {card.createdBy.name}
              <small>{fullDateTime(card.createdAt)}</small>
            </span>
          </div>
          <div className="card-modal-actions">
            {canWrite && (
              <button
                type="button"
                className={`button button-danger-ghost ${confirmDelete ? 'is-confirming' : ''}`}
                onClick={handleDelete}
                disabled={saving || deleting}
                onBlur={() => setConfirmDelete(false)}
              >
                {deleting ? <LoaderCircle size={15} className="spin" /> : <Trash2 size={15} />}
                {confirmDelete ? 'Confirm delete' : 'Delete'}
              </button>
            )}
            <button type="button" className="button button-ghost" onClick={onClose}>
              Cancel
            </button>
            {canWrite && (
              <button
                type="button"
                className="button button-primary"
                onClick={handleSave}
                disabled={!title.trim() || !dirty || saving}
              >
                {saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            )}
          </div>
        </div>
      }
    >
      {!canWrite && (
        <div className="read-only-banner">
          <LockKeyhole size={15} />
          You can view this card, but your role can't edit cards in {column?.title ?? 'this column'}.
        </div>
      )}

      <div className="card-modal-layout">
        <div className="card-main-fields">
          <label className="field field-title">
            <span>Title</span>
            <textarea
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              rows={2}
              maxLength={240}
              disabled={!canWrite}
            />
          </label>

          <label className="field">
            <span>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Add context, acceptance criteria or a useful link…"
              rows={7}
              maxLength={4000}
              disabled={!canWrite}
            />
          </label>

          <div className="field">
            <span>Labels</span>
            <div className="label-editor">
              {labels.map((label) => (
                <span key={label} className={`label-chip label-${labelTone(label)}`}>
                  {label}
                  {canWrite && (
                    <button type="button" onClick={() => removeLabel(label)} aria-label={`Remove ${label}`}>
                      <X size={11} />
                    </button>
                  )}
                </span>
              ))}
              {canWrite && labels.length < 6 && (
                <div className="label-input-wrap">
                  <Tag size={13} />
                  <input
                    value={labelInput}
                    onChange={(event) => setLabelInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ',') {
                        event.preventDefault()
                        addLabel()
                      }
                    }}
                    onBlur={addLabel}
                    placeholder="Add label…"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="field">
            <span>Priority</span>
            <div className="priority-picker">
              {PRIORITIES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`priority-option priority-${option.value.toLowerCase()} ${
                    priority === option.value ? 'selected' : ''
                  }`}
                  onClick={() => setPriority(option.value)}
                  disabled={!canWrite}
                >
                  <i />
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside className="card-side-fields">
          <div className="side-field">
            <label>
              <CircleDot size={14} /> Status
            </label>
            <div className="select-wrap">
              <select
                value={card.columnId}
                onChange={(event) => handleColumnChange(event.target.value)}
                disabled={!canWrite}
              >
                {board.columns.map((candidate) => {
                  const allowed =
                    canWriteColumn(board.role, candidate.writeRole) &&
                    (candidate.id === card.columnId ||
                      candidate.wipLimit === null ||
                      candidate.cards.filter((item) => item.id !== card.id).length < candidate.wipLimit)

                  return (
                    <option key={candidate.id} value={candidate.id} disabled={!allowed}>
                      {candidate.title}
                      {!allowed && candidate.id !== card.columnId ? ' (restricted)' : ''}
                    </option>
                  )
                })}
              </select>
              <ChevronDown size={14} />
            </div>
          </div>

          <div className="side-field">
            <label>
              <UserRound size={14} /> Assignee
            </label>
            <div className="select-wrap">
              <select
                value={assigneeId}
                onChange={(event) => setAssigneeId(event.target.value)}
                disabled={!canWrite}
              >
                <option value="">Unassigned</option>
                {board.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </div>
          </div>

          <div className="side-field">
            <label>
              <CalendarDays size={14} /> Due date
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              disabled={!canWrite}
            />
            {dueDate && canWrite && (
              <button type="button" className="text-button" onClick={() => setDueDate('')}>
                Clear date
              </button>
            )}
          </div>

          <div className="side-field">
            <label>
              <Flag size={14} /> Card priority
            </label>
            <span className={`priority-pill priority-${priority.toLowerCase()}`}>
              <i /> {priority}
            </span>
          </div>

          <div className="side-field side-meta">
            <span>Last updated</span>
            <strong>{fullDateTime(card.updatedAt)}</strong>
          </div>
        </aside>
      </div>

      {error && <div className="form-error card-error" role="alert">{error}</div>}
    </Modal>
  )
}
