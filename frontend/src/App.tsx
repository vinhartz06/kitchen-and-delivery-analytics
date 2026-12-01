import { useEffect, useState } from 'react'
import { Dashboard } from './components/Dashboard'
import { ProtectedRoute } from './components/ProtectedRoute'
import { clearSession, getStoredSession, restoreSupabaseSession } from './lib/auth'
import { checkDatabaseConnection } from './lib/queries'
import { isSupabaseConfigured } from './lib/supabase'
import type { AuthSession } from './types/auth'

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() => getStoredSession())
  const [localStatus, setLocalStatus] = useState<{ ok: boolean; message: string } | null>(null)

  useEffect(() => {
    let active = true
    restoreSupabaseSession()
      .then((restored) => {
        if (active) setSession(restored)
      })
      .catch(() => {
        // Keep current state if session check fails
      })
    return () => {
      active = false
    }
  }, [])

  const isLocalMode = Boolean(
    session && (session.authSource === 'local_fallback' || !isSupabaseConfigured),
  )

  useEffect(() => {
    if (!session || !isLocalMode) {
      setLocalStatus(null)
      return
    }
    let active = true
    checkDatabaseConnection(true)
      .then((res) => {
        if (active) setLocalStatus(res)
      })
      .catch(() => {
        if (active) setLocalStatus({ ok: false, message: 'Start python scripts/local_api.py' })
      })
    return () => {
      active = false
    }
  }, [session, isLocalMode])

  async function handleLogout() {
    await clearSession()
    setSession(null)
  }

  return (
    <ProtectedRoute session={session} onLoginSuccess={setSession}>
      {session && (
        <Dashboard
          session={session}
          isLocalMode={isLocalMode}
          localStatus={localStatus}
          onLogout={handleLogout}
        />
      )}
    </ProtectedRoute>
  )
}

export default App
