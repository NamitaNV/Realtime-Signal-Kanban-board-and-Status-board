import { useState, type FormEvent } from 'react'
import { Check, LayoutGrid, LoaderCircle, Plus } from 'lucide-react'
import { Modal } from './Modal'

interface CreateBoardModalProps {
  onClose: () => void
  onCreate: (name: string, description: string, accent: string) => Promise<void>
}

const COLORS = ['#635BFF', '#DE6B4E', '#138A7E', '#D9A33B', '#B96A9C', '#3C7DCE']

export function CreateBoardModal({ onClose, onCreate }: CreateBoardModalProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [accent, setAccent] = useState(COLORS[0])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      await onCreate(name.trim(), description.trim(), accent)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the board.')
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Create a board"
      subtitle="Start with four flexible columns — you can shape them later."
      onClose={onClose}
      width="small"
      footer={
        <>
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="create-board-form"
            className="button button-primary"
            disabled={!name.trim() || saving}
          >
            {saving ? <LoaderCircle size={15} className="spin" /> : <Plus size={15} />}
            {saving ? 'Creating…' : 'Create board'}
          </button>
        </>
      }
    >
      <form id="create-board-form" className="create-board-form" onSubmit={submit}>
        <div
          className="new-board-preview"
          style={{ borderColor: `${accent}42`, background: `${accent}0d` }}
        >
          <span className="new-board-preview-icon" style={{ backgroundColor: accent }}>
            {name.trim() ? name.trim().charAt(0).toUpperCase() : <LayoutGrid size={20} />}
          </span>
          <div>
            <strong>{name.trim() || 'Your new board'}</strong>
            <span>{description.trim() || 'A shared space for the work that matters.'}</span>
          </div>
        </div>

        <label className="field">
          <span>Board name</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Mobile app launch"
            maxLength={120}
          />
        </label>

        <label className="field">
          <span>Description <em>optional</em></span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What is this team working toward?"
            rows={3}
            maxLength={500}
          />
        </label>

        <div className="field">
          <span>Board color</span>
          <div className="color-swatches">
            {COLORS.map((color) => (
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

        {error && <div className="form-error" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
