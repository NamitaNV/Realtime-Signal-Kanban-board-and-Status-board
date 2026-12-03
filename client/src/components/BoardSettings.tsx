import { useMemo, useState, type FormEvent } from 'react'
import {
  Check,
  ChevronDown,
  Columns3,
  LoaderCircle,
  LockKeyhole,
  Plus,
  Settings2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import type { BoardColumn, BoardRole, BoardSnapshot } from '../lib/types'
import { ROLE_LABELS, roleDescription } from '../lib/permissions'
import { Avatar } from './Avatar'
import { Modal } from './Modal'

type SettingsTab = 'general' | 'columns' | 'members'

interface ColumnInput {
  title: string
  accent: string
  writeRole: BoardRole
  wipLimit: number | null
}

interface BoardSettingsProps {
  board: BoardSnapshot
  currentUserId: string
  defaultTab: SettingsTab
  focusColumnId?: string | null
  onClose: () => void
  onUpdateBoard: (name: string, description: string, accent: string) => Promise<void>
  onCreateColumn: (input: ColumnInput) => Promise<void>
  onUpdateColumn: (columnId: string, input: ColumnInput) => Promise<void>
  onDeleteColumn: (columnId: string) => Promise<void>
  onAddMember: (email: string, role: BoardRole) => Promise<void>
  onUpdateMember: (memberId: string, role: BoardRole) => Promise<void>
  onRemoveMember: (memberId: string) => Promise<void>
  onDeleteBoard: () => Promise<void>
}

const BOARD_COLORS = ['#635BFF', '#DE6B4E', '#138A7E', '#D9A33B', '#B96A9C', '#3C7DCE']
const COLUMN_COLORS = ['#7C6FE8', '#DE6B4E', '#138A7E', '#D9A33B', '#5A8F6B', '#3C7DCE', '#B96A9C']

function errorMessage(caught: unknown, fallback: string) {
  return caught instanceof Error ? caught.message : fallback
}

export function BoardSettings({
  board,
  currentUserId,
  defaultTab,
  focusColumnId,
  onClose,
  onUpdateBoard,
  onCreateColumn,
  onUpdateColumn,
  onDeleteColumn,
  onAddMember,
  onUpdateMember,
  onRemoveMember,
  onDeleteBoard,
}: BoardSettingsProps) {
  const [tab, setTab] = useState<SettingsTab>(defaultTab)
  const [name, setName] = useState(board.name)
  const [description, setDescription] = useState(board.description)
  const [accent, setAccent] = useState(board.accent)
  const [boardSaving, setBoardSaving] = useState(false)
  const [deletingBoard, setDeletingBoard] = useState(false)
  const [confirmBoardDelete, setConfirmBoardDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [editingColumnId, setEditingColumnId] = useState<string | null>(focusColumnId ?? null)
  const [addingColumn, setAddingColumn] = useState(false)

  const [memberEmail, setMemberEmail] = useState('')
  const [memberRole, setMemberRole] = useState<BoardRole>('Member')
  const [addingMember, setAddingMember] = useState(false)
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)

  const generalDirty = useMemo(
    () =>
      name.trim() !== board.name ||
      description !== board.description ||
      accent !== board.accent,
    [accent, board.accent, board.description, board.name, description, name],
  )

  const saveGeneral = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim() || boardSaving) return
    setBoardSaving(true)
    setError(null)
    try {
      await onUpdateBoard(name.trim(), description.trim(), accent)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not update the board.'))
    } finally {
      setBoardSaving(false)
    }
  }

  const deleteBoard = async () => {
    if (!confirmBoardDelete) {
      setConfirmBoardDelete(true)
      return
    }
    setDeletingBoard(true)
    setError(null)
    try {
      await onDeleteBoard()
      onClose()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not delete the board.'))
      setDeletingBoard(false)
    }
  }

  const addMember = async (event: FormEvent) => {
    event.preventDefault()
    if (!memberEmail.trim() || addingMember) return
    setAddingMember(true)
    setError(null)
    try {
      await onAddMember(memberEmail.trim(), memberRole)
      setMemberEmail('')
      setMemberRole('Member')
    } catch (caught) {
      setError(errorMessage(caught, 'Could not add that member.'))
    } finally {
      setAddingMember(false)
    }
  }

  const changeMemberRole = async (memberId: string, role: BoardRole) => {
    setBusyMemberId(memberId)
    setError(null)
    try {
      await onUpdateMember(memberId, role)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not change that role.'))
    } finally {
      setBusyMemberId(null)
    }
  }

  const removeMember = async (memberId: string) => {
    if (confirmRemoveId !== memberId) {
      setConfirmRemoveId(memberId)
      return
    }
    setBusyMemberId(memberId)
    setError(null)
    try {
      await onRemoveMember(memberId)
      setConfirmRemoveId(null)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not remove that member.'))
    } finally {
      setBusyMemberId(null)
    }
  }

  return (
    <Modal
      title="Board settings"
      subtitle={board.name}
      onClose={onClose}
      width="large"
      className="settings-modal"
      footer={
        <span className="settings-footnote">
          <ShieldCheck size={14} />
          Changes are broadcast to everyone viewing this board.
        </span>
      }
    >
      <div className="settings-layout">
        <nav className="settings-tabs" aria-label="Board settings sections">
          <button
            type="button"
            className={tab === 'general' ? 'active' : ''}
            onClick={() => setTab('general')}
          >
            <Settings2 size={16} /> General
          </button>
          <button
            type="button"
            className={tab === 'columns' ? 'active' : ''}
            onClick={() => setTab('columns')}
          >
            <Columns3 size={16} /> Columns
            <span>{board.columns.length}</span>
          </button>
          <button
            type="button"
            className={tab === 'members' ? 'active' : ''}
            onClick={() => setTab('members')}
          >
            <Users size={16} /> Members
            <span>{board.members.length}</span>
          </button>
        </nav>

        <div className="settings-content">
          {error && <div className="form-error settings-error" role="alert">{error}</div>}

          {tab === 'general' && (
            <form className="settings-form" onSubmit={saveGeneral}>
              <div className="settings-section-heading">
                <h3>Board details</h3>
                <p>How this space appears to everyone on the team.</p>
              </div>

              <label className="field">
                <span>Board name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={120}
                />
              </label>

              <label className="field">
                <span>Description</span>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={500}
                  rows={3}
                />
              </label>

              <div className="field">
                <span>Board color</span>
                <div className="color-swatches">
                  {BOARD_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`color-swatch ${accent === color ? 'selected' : ''}`}
                      style={{ backgroundColor: color }}
                      onClick={() => setAccent(color)}
                      aria-label={`Use ${color}`}
                    >
                      {accent === color && <Check size={14} />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-actions">
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={!generalDirty || !name.trim() || boardSaving}
                >
                  {boardSaving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
                  {boardSaving ? 'Saving…' : 'Save details'}
                </button>
              </div>

              {board.role === 'Owner' && (
                <div className="danger-zone">
                  <div>
                    <h4>Delete this board</h4>
                    <p>All columns, cards and activity history will be permanently removed.</p>
                  </div>
                  <button
                    type="button"
                    className={`button button-danger-ghost ${confirmBoardDelete ? 'is-confirming' : ''}`}
                    onClick={deleteBoard}
                    disabled={deletingBoard}
                    onBlur={() => setConfirmBoardDelete(false)}
                  >
                    {deletingBoard ? <LoaderCircle size={15} className="spin" /> : <Trash2 size={15} />}
                    {confirmBoardDelete ? 'Click again to confirm' : 'Delete board'}
                  </button>
                </div>
              )}
            </form>
          )}

          {tab === 'columns' && (
            <div className="settings-columns">
              <div className="settings-section-heading">
                <h3>Columns</h3>
                <p>
                  Set work-in-progress limits and decide who can add, edit or move cards in each
                  column.
                </p>
              </div>

              <div className="column-settings-list">
                {board.columns.map((column) => (
                  <ColumnSettingsRow
                    key={column.id}
                    column={column}
                    expanded={editingColumnId === column.id}
                    onToggle={() => setEditingColumnId(editingColumnId === column.id ? null : column.id)}
                    onSave={async (input) => {
                      await onUpdateColumn(column.id, input)
                      setEditingColumnId(null)
                    }}
                    onDelete={async () => {
                      await onDeleteColumn(column.id)
                      setEditingColumnId(null)
                    }}
                    onError={(message) => setError(message)}
                  />
                ))}
              </div>

              {addingColumn ? (
                <NewColumnForm
                  defaultPosition={board.columns.length}
                  onCancel={() => setAddingColumn(false)}
                  onCreate={async (input) => {
                    await onCreateColumn(input)
                    setAddingColumn(false)
                  }}
                  onError={(message) => setError(message)}
                />
              ) : (
                <button type="button" className="add-setting-row" onClick={() => setAddingColumn(true)}>
                  <Plus size={16} /> Add column
                </button>
              )}
            </div>
          )}

          {tab === 'members' && (
            <div className="settings-members">
              <div className="settings-section-heading">
                <h3>Members</h3>
                <p>Board roles control what people can see and change.</p>
              </div>

              <div className="member-settings-list">
                {board.members.map((member) => {
                  const isSelf = member.id === currentUserId
                  const isOwner = member.role === 'Owner'
                  const busy = busyMemberId === member.id

                  return (
                    <div className="member-settings-row" key={member.id}>
                      <Avatar user={member} size={36} />
                      <div className="member-settings-copy">
                        <strong>
                          {member.name} {isSelf && <span className="you-badge">You</span>}
                        </strong>
                        <span>
                          {member.email} · {member.title}
                        </span>
                      </div>
                      <div className="member-settings-controls">
                        {isOwner || isSelf ? (
                          <span className={`role-chip role-${member.role.toLowerCase()}`}>
                            {ROLE_LABELS[member.role]}
                          </span>
                        ) : (
                          <div className="select-wrap compact">
                            <select
                              value={member.role}
                              onChange={(event) =>
                                void changeMemberRole(member.id, event.target.value as BoardRole)
                              }
                              disabled={busy}
                              aria-label={`Role for ${member.name}`}
                            >
                              <option value="Viewer">Viewer</option>
                              <option value="Member">Member</option>
                              <option value="Admin">Admin</option>
                            </select>
                            <ChevronDown size={13} />
                          </div>
                        )}
                        {!isOwner && !isSelf && (
                          <button
                            type="button"
                            className={`icon-button member-remove ${
                              confirmRemoveId === member.id ? 'confirming' : ''
                            }`}
                            onClick={() => void removeMember(member.id)}
                            onBlur={() => setConfirmRemoveId(null)}
                            disabled={busy}
                            title={
                              confirmRemoveId === member.id
                                ? 'Click again to remove'
                                : `Remove ${member.name}`
                            }
                            aria-label={`Remove ${member.name}`}
                          >
                            {busy ? <LoaderCircle size={15} className="spin" /> : <Trash2 size={15} />}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <form className="add-member-form" onSubmit={addMember}>
                <div className="add-member-heading">
                  <UserPlus size={15} />
                  <span>Add a teammate</span>
                </div>
                <div className="add-member-controls">
                  <input
                    type="email"
                    value={memberEmail}
                    onChange={(event) => setMemberEmail(event.target.value)}
                    placeholder="teammate@flowboard.dev"
                    disabled={addingMember}
                  />
                  <div className="select-wrap compact">
                    <select
                      value={memberRole}
                      onChange={(event) => setMemberRole(event.target.value as BoardRole)}
                      disabled={addingMember}
                      aria-label="New member role"
                    >
                      <option value="Viewer">Viewer</option>
                      <option value="Member">Member</option>
                      <option value="Admin">Admin</option>
                    </select>
                    <ChevronDown size={13} />
                  </div>
                  <button
                    type="submit"
                    className="button button-primary button-small"
                    disabled={!memberEmail.trim() || addingMember}
                  >
                    {addingMember ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />}
                    Add
                  </button>
                </div>
                <p className="add-member-hint">
                  Demo accounts: dev@flowboard.dev · lena@flowboard.dev · sam@flowboard.dev ·
                  jordan@flowboard.dev
                </p>
              </form>

              <div className="role-guide">
                {(['Viewer', 'Member', 'Admin', 'Owner'] as BoardRole[]).map((role) => (
                  <div key={role}>
                    <span className={`role-chip role-${role.toLowerCase()}`}>{ROLE_LABELS[role]}</span>
                    <p>{roleDescription(role)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function ColumnSettingsRow({
  column,
  expanded,
  onToggle,
  onSave,
  onDelete,
  onError,
}: {
  column: BoardColumn
  expanded: boolean
  onToggle: () => void
  onSave: (input: ColumnInput) => Promise<void>
  onDelete: () => Promise<void>
  onError: (message: string) => void
}) {
  const [title, setTitle] = useState(column.title)
  const [accent, setAccent] = useState(column.accent)
  const [writeRole, setWriteRole] = useState<BoardRole>(column.writeRole)
  const [wip, setWip] = useState(column.wipLimit?.toString() ?? '')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await onSave({
        title: title.trim(),
        accent,
        writeRole,
        wipLimit: wip ? Number(wip) : null,
      })
    } catch (caught) {
      onError(errorMessage(caught, 'Could not update this column.'))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    try {
      await onDelete()
    } catch (caught) {
      onError(errorMessage(caught, 'Could not delete this column.'))
    }
  }

  return (
    <div className={`column-setting-row ${expanded ? 'expanded' : ''}`}>
      <button type="button" className="column-setting-summary" onClick={onToggle}>
        <span className="column-color-dot" style={{ backgroundColor: column.accent }} />
        <strong>{column.title}</strong>
        <span className="column-setting-badge">
          {column.writeRole === 'Admin' ? (
            <>
              <LockKeyhole size={12} /> Admins only
            </>
          ) : (
            'Members can edit'
          )}
        </span>
        <span className="column-setting-count">{column.cards.length} cards</span>
        {column.wipLimit !== null && <span className="column-setting-count">WIP {column.wipLimit}</span>}
        <ChevronDown size={15} className="column-setting-chevron" />
      </button>

      {expanded && (
        <form className="column-edit-form" onSubmit={save}>
          <div className="column-edit-grid">
            <label className="field">
              <span>Column name</span>
              <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} />
            </label>
            <label className="field">
              <span>Who can edit</span>
              <div className="select-wrap">
                <select
                  value={writeRole}
                  onChange={(event) => setWriteRole(event.target.value as BoardRole)}
                >
                  <option value="Member">All members</option>
                  <option value="Admin">Admins only</option>
                </select>
                <ChevronDown size={14} />
              </div>
            </label>
            <label className="field">
              <span>WIP limit</span>
              <input
                type="number"
                min={1}
                max={50}
                value={wip}
                onChange={(event) => setWip(event.target.value)}
                placeholder="No limit"
              />
            </label>
          </div>
          <div className="field">
            <span>Column color</span>
            <div className="color-swatches small">
              {COLUMN_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`color-swatch ${accent === color ? 'selected' : ''}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setAccent(color)}
                  aria-label={`Use ${color}`}
                >
                  {accent === color && <Check size={12} />}
                </button>
              ))}
            </div>
          </div>
          <div className="column-edit-actions">
            <button
              type="button"
              className={`button button-danger-ghost button-small ${
                confirmDelete ? 'is-confirming' : ''
              }`}
              onClick={() => void remove()}
              onBlur={() => setConfirmDelete(false)}
            >
              <Trash2 size={14} />
              {confirmDelete ? 'Confirm delete' : 'Delete column'}
            </button>
            <button type="submit" className="button button-primary button-small" disabled={saving || !title.trim()}>
              {saving ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}
              {saving ? 'Saving…' : 'Save column'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function NewColumnForm({
  defaultPosition,
  onCancel,
  onCreate,
  onError,
}: {
  defaultPosition: number
  onCancel: () => void
  onCreate: (input: ColumnInput) => Promise<void>
  onError: (message: string) => void
}) {
  const [title, setTitle] = useState('')
  const [writeRole, setWriteRole] = useState<BoardRole>('Member')
  const [wip, setWip] = useState('')
  const [accent, setAccent] = useState(COLUMN_COLORS[defaultPosition % COLUMN_COLORS.length])
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || saving) return
    setSaving(true)
    try {
      await onCreate({
        title: title.trim(),
        accent,
        writeRole,
        wipLimit: wip ? Number(wip) : null,
      })
    } catch (caught) {
      onError(errorMessage(caught, 'Could not create this column.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="new-column-form" onSubmit={submit}>
      <div className="new-column-heading">
        <Plus size={15} /> New column
      </div>
      <div className="column-edit-grid">
        <label className="field">
          <span>Name</span>
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Ready to ship"
            maxLength={80}
          />
        </label>
        <label className="field">
          <span>Who can edit</span>
          <div className="select-wrap">
            <select value={writeRole} onChange={(event) => setWriteRole(event.target.value as BoardRole)}>
              <option value="Member">All members</option>
              <option value="Admin">Admins only</option>
            </select>
            <ChevronDown size={14} />
          </div>
        </label>
        <label className="field">
          <span>WIP limit</span>
          <input
            type="number"
            min={1}
            max={50}
            value={wip}
            onChange={(event) => setWip(event.target.value)}
            placeholder="No limit"
          />
        </label>
      </div>
      <div className="column-edit-actions">
        <div className="color-swatches small">
          {COLUMN_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              className={`color-swatch ${accent === color ? 'selected' : ''}`}
              style={{ backgroundColor: color }}
              onClick={() => setAccent(color)}
              aria-label={`Use ${color}`}
            >
              {accent === color && <Check size={12} />}
            </button>
          ))}
        </div>
        <div className="column-edit-buttons">
          <button type="button" className="button button-ghost button-small" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="button button-primary button-small" disabled={saving || !title.trim()}>
            {saving ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />}
            {saving ? 'Adding…' : 'Add column'}
          </button>
        </div>
      </div>
    </form>
  )
}
