import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, LoaderCircle, LockKeyhole, Mail, Sparkles } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import type { DemoUser, BoardRole } from '../lib/types'
import { Avatar } from './Avatar'
import { Logo } from './Logo'

const ROLE_HINTS: Record<string, BoardRole> = {
  'maya@flowboard.dev': 'Owner',
  'dev@flowboard.dev': 'Admin',
  'lena@flowboard.dev': 'Member',
  'sam@flowboard.dev': 'Member',
  'jordan@flowboard.dev': 'Viewer',
}

const DEMO_PASSWORD = 'demo123'

interface LoginScreenProps {
  onLogin: (email: string, password: string) => Promise<void>
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const [demoUsers, setDemoUsers] = useState<DemoUser[]>([])
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .demoUsers()
      .then((users) => {
        if (!cancelled) setDemoUsers(users)
      })
      .catch(() => {
        if (!cancelled) setError('Could not reach the demo server. Is the API running?')
      })
      .finally(() => {
        if (!cancelled) setLoadingUsers(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const signIn = async (nextEmail: string, nextPassword: string, key: string) => {
    setBusy(key)
    setError(null)
    try {
      await onLogin(nextEmail, nextPassword)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not sign in. Please try again.')
      setBusy(null)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter your email and password to continue.')
      return
    }
    void signIn(email.trim(), password, 'form')
  }

  const handleDemo = (user: DemoUser) => {
    setEmail(user.email)
    setPassword(DEMO_PASSWORD)
    void signIn(user.email, DEMO_PASSWORD, user.id)
  }

  return (
    <main className="login-screen">
      <section className="login-visual">
        <div className="login-brand">
          <Logo />
        </div>

        <div className="login-copy">
          <span className="eyebrow">
            <Sparkles size={13} /> Real-time collaboration
          </span>
          <h1>
            Every move,
            <br />
            every update,
            <br />
            <em>everyone in sync.</em>
          </h1>
          <p>
            A shared kanban board that updates the moment your team does. Drag a card, change a
            status, and watch it land everywhere instantly.
          </p>
        </div>

        <div className="login-board-art" aria-hidden="true">
          <div className="art-column">
            <div className="art-column-head">
              <span className="art-dot violet" /> Ideas <span>3</span>
            </div>
            <div className="art-card">
              <span className="art-label lime">Research</span>
              <strong>Customer interview synthesis</strong>
              <div className="art-card-foot">
                <span className="art-avatar coral">LO</span>
                <span className="art-date">Tomorrow</span>
              </div>
            </div>
            <div className="art-card art-card-short">
              <span className="art-label sky">Growth</span>
              <strong>Self-serve onboarding</strong>
            </div>
          </div>
          <div className="art-column raised">
            <div className="art-column-head">
              <span className="art-dot teal" /> Build <span>4</span>
            </div>
            <div className="art-card active-card">
              <div className="art-drag-line" />
              <span className="art-label peach">Real-time</span>
              <strong>Realtime board sync</strong>
              <div className="art-card-foot">
                <span className="art-avatar teal">DP</span>
                <span className="art-live"><i /> Live</span>
              </div>
            </div>
            <div className="art-card art-card-short">
              <span className="art-label violet">Security</span>
              <strong>Column permissions</strong>
            </div>
          </div>
          <div className="art-column">
            <div className="art-column-head">
              <span className="art-dot amber" /> Shipped <span>2</span>
            </div>
            <div className="art-card art-card-done">
              <span className="art-check">✓</span>
              <strong>Presence indicators</strong>
              <div className="art-card-foot">
                <span className="art-avatar violet">MC</span>
                <span className="art-date">2h ago</span>
              </div>
            </div>
          </div>
        </div>

        <div className="login-visual-footer">
          <span className="login-live">
            <i /> Live board sync
          </span>
          <span>ASP.NET Core · SignalR · React</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-form-wrap">
          <div className="login-mobile-brand">
            <Logo />
          </div>

          <div className="login-heading">
            <span className="eyebrow soft">Welcome back</span>
            <h2>Sign in to Flowboard</h2>
            <p>Pick a demo role to explore the board, or use the seeded credentials.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <label className="field">
              <span>Email</span>
              <div className="input-with-icon">
                <Mail size={16} />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@company.com"
                  autoComplete="username"
                  disabled={busy !== null}
                />
              </div>
            </label>

            <label className="field">
              <span>Password</span>
              <div className="input-with-icon">
                <LockKeyhole size={16} />
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="demo123"
                  autoComplete="current-password"
                  disabled={busy !== null}
                />
              </div>
            </label>

            {error && <div className="form-error" role="alert">{error}</div>}

            <button type="submit" className="button button-primary button-large" disabled={busy !== null}>
              {busy === 'form' ? <LoaderCircle size={17} className="spin" /> : <ArrowRight size={17} />}
              {busy === 'form' ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="login-divider">
            <span>or continue as a demo role</span>
          </div>

          <div className={`demo-grid ${loadingUsers ? 'is-loading' : ''}`}>
            {loadingUsers &&
              Array.from({ length: 4 }).map((_, index) => (
                <div className="demo-user demo-skeleton" key={index}>
                  <span className="skeleton skeleton-avatar" />
                  <span className="demo-user-copy">
                    <span className="skeleton skeleton-line" />
                    <span className="skeleton skeleton-line short" />
                  </span>
                </div>
              ))}

            {!loadingUsers &&
              demoUsers.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  className="demo-user"
                  onClick={() => handleDemo(user)}
                  disabled={busy !== null}
                  aria-label={`Sign in as ${user.name}, ${ROLE_HINTS[user.email] ?? 'Member'}`}
                >
                  <Avatar user={user} size={36} />
                  <span className="demo-user-copy">
                    <strong>{user.name}</strong>
                    <span>{user.title}</span>
                  </span>
                  <span className={`role-chip role-${(ROLE_HINTS[user.email] ?? 'Member').toLowerCase()}`}>
                    {busy === user.id ? <LoaderCircle size={12} className="spin" /> : ROLE_HINTS[user.email] ?? 'Member'}
                  </span>
                </button>
              ))}
          </div>

          <p className="login-hint">
            Shared demo password: <code>demo123</code>. Open a second tab to watch moves land live.
            Use a separate browser profile to sign in as a different demo role.
          </p>
        </div>
      </section>
    </main>
  )
}
