import { useEffect, useState } from 'react'
import { api } from './lib/api'
import type { Me } from './lib/types'
import { LoginScreen } from './components/LoginScreen'
import { Logo, LogoMark } from './components/Logo'
import { Workspace } from './components/Workspace'

function App() {
  const [user, setUser] = useState<Me | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false

    api
      .me()
      .then((current) => {
        if (!cancelled) setUser(current)
      })
      .catch(() => {
        if (!cancelled) setUser(null)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const login = async (email: string, password: string) => {
    const current = await api.login(email, password)
    setUser(current)
  }

  const logout = async () => {
    try {
      await api.logout()
    } finally {
      setUser(null)
    }
  }

  if (user === undefined) {
    return (
      <div className="app-splash">
        <div className="app-splash-inner">
          <span className="splash-mark"><LogoMark size={44} /></span>
          <Logo />
          <span className="splash-status">
            <i /> Connecting to your workspace
          </span>
        </div>
      </div>
    )
  }

  if (user === null) {
    return <LoginScreen onLogin={login} />
  }

  return (
    <Workspace
      key={user.id}
      user={user}
      onSessionExpired={() => setUser(null)}
      onLogout={() => void logout()}
    />
  )
}

export default App
