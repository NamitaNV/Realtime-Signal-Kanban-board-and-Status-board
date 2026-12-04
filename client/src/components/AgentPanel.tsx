import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Bot,
  Check,
  CircleSlash,
  Clock,
  History,
  LoaderCircle,
  Play,
  RefreshCw,
  ScanEye,
  Sparkles,
  Tag,
  UserRound,
} from 'lucide-react'
import { api } from '../lib/api'
import type {
  AgentAction,
  AgentRun,
  AgentSettings,
  AgentSettingsInput,
  AgentState,
} from '../lib/types'
import { relativeTime } from '../lib/time'
import { Modal } from './Modal'

interface AgentPanelProps {
  boardId: string
  onClose: () => void
  onOpenCard: (cardId: string) => void
  onRun: (dryRun: boolean) => Promise<AgentRun>
  onSaveSettings: (settings: AgentSettingsInput) => Promise<AgentSettings>
}

function toInput(settings: AgentSettings): AgentSettingsInput {
  return {
    autoRunEnabled: settings.autoRunEnabled,
    autoAssignHighPriority: settings.autoAssignHighPriority,
    enforceWipLimits: settings.enforceWipLimits,
    flagStaleCards: settings.flagStaleCards,
    staleDays: settings.staleDays,
    maxActionsPerRun: settings.maxActionsPerRun,
  }
}

function errorMessage(caught: unknown, fallback: string) {
  return caught instanceof Error ? caught.message : fallback
}

const STATUS_LABELS: Record<AgentRun['status'], string> = {
  Proposed: 'Preview',
  Applied: 'Applied',
  Failed: 'Failed',
}

export function AgentPanel({
  boardId,
  onClose,
  onOpenCard,
  onRun,
  onSaveSettings,
}: AgentPanelProps) {
  const [state, setState] = useState<AgentState | null>(null)
  const [draft, setDraft] = useState<AgentSettingsInput | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState<'preview' | 'apply' | null>(null)
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api
      .agentState(boardId)
      .then((next) => {
        if (cancelled) return
        setState(next)
        setDraft(toInput(next.settings))
        setSelectedRunId(next.runs[0]?.id ?? null)
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught, 'Could not load the board agent.'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [boardId])

  const dirty = useMemo(() => {
    if (!state || !draft) return false
    const saved = toInput(state.settings)
    return (Object.keys(saved) as (keyof AgentSettingsInput)[]).some(
      (key) => saved[key] !== draft[key],
    )
  }, [draft, state])

  const selectedRun = useMemo(() => {
    if (!state) return null
    return state.runs.find((run) => run.id === selectedRunId) ?? state.runs[0] ?? null
  }, [selectedRunId, state])

  const update = <K extends keyof AgentSettingsInput>(key: K, value: AgentSettingsInput[K]) => {
    setDraft((current) => (current ? { ...current, [key]: value } : current))
  }

  const saveSettings = useCallback(async () => {
    if (!draft || saving) return
    setSaving(true)
    setError(null)
    try {
      const settings = await onSaveSettings(draft)
      setState((current) => (current ? { ...current, settings } : current))
      setDraft(toInput(settings))
    } catch (caught) {
      setError(errorMessage(caught, 'Could not save agent settings.'))
    } finally {
      setSaving(false)
    }
  }, [draft, onSaveSettings, saving])

  const runAgent = useCallback(
    async (dryRun: boolean) => {
      if (running) return
      setRunning(dryRun ? 'preview' : 'apply')
      setError(null)
      try {
        const run = await onRun(dryRun)
        setState((current) =>
          current ? { ...current, runs: [run, ...current.runs].slice(0, 12) } : current,
        )
        setSelectedRunId(run.id)
      } catch (caught) {
        setError(errorMessage(caught, 'The agent run did not complete.'))
      } finally {
        setRunning(null)
      }
    },
    [onRun, running],
  )

  const busy = running !== null || saving

  return (
    <Modal
      title="Board agent"
      subtitle="Autonomous triage with guardrails, live updates and a full audit trail."
      width="large"
      className="agent-modal"
      onClose={onClose}
    >
      {loading ? (
        <div className="agent-loading">
          <LoaderCircle size={18} className="spin" /> Loading the agent…
        </div>
      ) : !state || !draft ? (
        <div className="settings-error">{error ?? 'The agent is unavailable right now.'}</div>
      ) : (
        <div className="agent-layout">
          <div className="agent-identity">
            <span className="agent-avatar">
              <Bot size={18} />
            </span>
            <div className="agent-identity-copy">
              <strong>Flowbot</strong>
              <span>
                Runs as a system actor. Actions use the same permissions, WIP limits and SignalR
                events as human edits.
              </span>
            </div>
            <span className={`agent-mode ${draft.autoRunEnabled ? 'is-auto' : ''}`}>
              {draft.autoRunEnabled ? 'Background on' : 'Manual only'}
            </span>
          </div>

          {error && <div className="settings-error">{error}</div>}

          <div className="agent-actions">
            <button
              type="button"
              className="button button-ghost"
              onClick={() => void runAgent(true)}
              disabled={busy}
            >
              {running === 'preview' ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <ScanEye size={16} />
              )}
              Preview plan
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void runAgent(false)}
              disabled={busy}
            >
              {running === 'apply' ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Sparkles size={16} />
              )}
              Run agent
            </button>
            <span className="agent-actions-note">
              Previews never change the board. A run applies each action, records it, and broadcasts
              the result to every open tab.
            </span>
          </div>

          <section className="agent-section">
            <div className="agent-section-heading">
              <h3>Guardrails</h3>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={saveSettings}
                disabled={!dirty || busy}
              >
                {saving ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}
                Save
              </button>
            </div>

            <div className="agent-policy-list">
              <ToggleRow
                label="Let the agent triage in the background"
                hint="Runs about every five minutes while the server is up."
                checked={draft.autoRunEnabled}
                disabled={saving}
                onChange={(value) => update('autoRunEnabled', value)}
              />
              <ToggleRow
                label="Own high-priority work"
                hint="Assigns unowned High and Urgent cards to the member with the lightest workload."
                checked={draft.autoAssignHighPriority}
                disabled={saving}
                onChange={(value) => update('autoAssignHighPriority', value)}
              />
              <ToggleRow
                label="Protect WIP limits"
                hint="Moves the lowest-priority excess cards back to a column with free capacity."
                checked={draft.enforceWipLimits}
                disabled={saving}
                onChange={(value) => update('enforceWipLimits', value)}
              />
              <ToggleRow
                label="Flag stale work"
                hint="Labels active cards that have not changed inside the stale window."
                checked={draft.flagStaleCards}
                disabled={saving}
                onChange={(value) => update('flagStaleCards', value)}
              />

              <div className="agent-number-row">
                <label className="field agent-number-field">
                  <span>Stale after (days)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={draft.staleDays}
                    disabled={saving || !draft.flagStaleCards}
                    onChange={(event) =>
                      update('staleDays', clamp(Number(event.target.value), 1, 60))
                    }
                  />
                </label>
                <label className="field agent-number-field">
                  <span>Max actions per run</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={draft.maxActionsPerRun}
                    disabled={saving}
                    onChange={(event) =>
                      update('maxActionsPerRun', clamp(Number(event.target.value), 1, 20))
                    }
                  />
                </label>
              </div>
            </div>
          </section>

          <section className="agent-section">
            <div className="agent-section-heading">
              <h3>Latest run</h3>
              {selectedRun && (
                <span className="agent-section-meta">
                  {selectedRun.trigger === 'Schedule' ? 'Background' : 'Manual'} ·{' '}
                  {relativeTime(selectedRun.createdAt)}
                </span>
              )}
            </div>

            {selectedRun ? (
              <RunCard run={selectedRun} onOpenCard={onOpenCard} />
            ) : (
              <p className="agent-empty">
                No runs yet. Preview a plan to see what the agent would do without touching the
                board.
              </p>
            )}
          </section>

          {state.runs.length > 0 && (
            <section className="agent-section">
              <div className="agent-section-heading">
                <h3>
                  <History size={14} /> Run history
                </h3>
                <span className="agent-section-meta">{state.runs.length} recent</span>
              </div>
              <ul className="agent-history">
                {state.runs.map((run) => (
                  <li key={run.id}>
                    <button
                      type="button"
                      className={`agent-history-row ${run.id === selectedRun?.id ? 'is-active' : ''}`}
                      onClick={() => setSelectedRunId(run.id)}
                    >
                      <span className={`agent-status agent-status-${run.status.toLowerCase()}`}>
                        {run.dryRun ? 'Preview' : STATUS_LABELS[run.status]}
                      </span>
                      <span className="agent-history-copy">{run.summary}</span>
                      <span className="agent-history-meta">
                        {run.trigger === 'Schedule' ? <RefreshCw size={12} /> : <Play size={12} />}
                        {relativeTime(run.createdAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="agent-footnote">
            {state.settings.updatedAt
              ? `Guardrails last saved ${relativeTime(state.settings.updatedAt)}.`
              : 'Guardrails are using defaults — save to store them for this board.'}
          </p>
        </div>
      )}
    </Modal>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className={`agent-toggle-row ${checked ? 'is-on' : ''}`}>
      <span className="agent-toggle-copy">
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <span className="agent-switch">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="agent-switch-track" aria-hidden="true">
          <span className="agent-switch-thumb" />
        </span>
      </span>
    </label>
  )
}

function RunCard({ run, onOpenCard }: { run: AgentRun; onOpenCard: (cardId: string) => void }) {
  return (
    <div className="agent-run">
      <header className="agent-run-header">
        <div>
          <span className={`agent-status agent-status-${run.status.toLowerCase()}`}>
            {run.dryRun ? 'Preview' : STATUS_LABELS[run.status]}
          </span>
          <p>{run.summary}</p>
        </div>
        <span className="agent-run-meta">
          <Clock size={12} />
          {new Date(run.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          {run.actionsApplied > 0 && <em>{run.actionsApplied} applied</em>}
          {run.actionsSkipped > 0 && <em>{run.actionsSkipped} skipped</em>}
        </span>
      </header>

      {run.actions.length === 0 ? (
        <p className="agent-empty">Nothing needed attention.</p>
      ) : (
        <ol className="agent-action-list">
          {run.actions.map((action) => (
            <li key={action.id} className={`agent-action agent-action-${action.status.toLowerCase()}`}>
              <span className={`agent-action-icon kind-${action.kind}`}>
                {actionIcon(action)}
              </span>
              <div className="agent-action-copy">
                <div className="agent-action-title">
                  {action.cardId ? (
                    <button type="button" onClick={() => onOpenCard(action.cardId!)}>
                      {action.detail}
                    </button>
                  ) : (
                    <span>{action.detail}</span>
                  )}
                  <span className={`agent-action-status status-${action.status.toLowerCase()}`}>
                    {action.status === 'Proposed'
                      ? 'Planned'
                      : action.status === 'Applied'
                        ? 'Done'
                        : 'Skipped'}
                  </span>
                </div>
                {action.reason && <p>{action.reason}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}

      <footer className="agent-run-footer">
        {run.triggeredBy ? (
          <span>
            Requested by {run.triggeredBy.name}
            {run.completedAt ? ` · finished ${relativeTime(run.completedAt)}` : ''}
          </span>
        ) : (
          <span>Started by the background scheduler</span>
        )}
        <span>{run.actions.length} decisions</span>
      </footer>
    </div>
  )
}

function actionIcon(action: AgentAction) {
  switch (action.kind) {
    case 'assign':
      return <UserRound size={15} />
    case 'move':
      return <ArrowRight size={15} />
    case 'label':
      return <Tag size={15} />
    default:
      return <CircleSlash size={15} />
  }
}

function clamp(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return min
  return Math.max(min, Math.min(max, Math.round(value)))
}
