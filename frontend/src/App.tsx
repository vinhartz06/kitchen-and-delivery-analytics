import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  LogOut,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react'
import { Dashboard } from './components/Dashboard'
import { ProtectedRoute } from './components/ProtectedRoute'
import { clearSession, getStoredSession, restoreSupabaseSession } from './lib/auth'
import { checkDatabaseConnection } from './lib/queries'
import { isSupabaseConfigured } from './lib/supabase'
import type { AuthSession } from './types/auth'

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() => getStoredSession())
  const [dbStatus, setDbStatus] = useState<{ state: 'checking' | 'ok' | 'error'; message: string }>({
    state: 'checking',
    message: 'Checking Supabase connection...',
  })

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

  useEffect(() => {
    if (!session) return
    const useFallback = session.authSource === 'local_fallback'
    let active = true
    checkDatabaseConnection(useFallback)
      .then((res) => {
        if (!active) return
        setDbStatus({ state: res.ok ? 'ok' : 'error', message: res.message })
      })
      .catch((err: unknown) => {
        if (!active) return
        const msg = err instanceof Error ? err.message : 'Connection failed'
        setDbStatus({ state: 'error', message: msg })
      })
    return () => {
      active = false
    }
  }, [session])

  async function handleLogout() {
    await clearSession()
    setSession(null)
  }

  return (
    <ProtectedRoute session={session} onLoginSuccess={setSession}>
      {session && (
        <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
          <header className="border-b border-[#E2E8F0] bg-white">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E3A8A]">
                  <UtensilsCrossed className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="font-serif text-lg font-semibold tracking-tight text-[#0F172A]">
                    Kitchen &amp; Delivery Analytics
                  </h1>
                  <p className="text-xs text-[#475569]">
                    Enterprise Data System — Online Kitchen &amp; Delivery Analytics
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
                    dbStatus.state === 'ok'
                      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
                      : dbStatus.state === 'error'
                        ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                  }`}
                >
                  {dbStatus.state === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {session.authSource === 'local_fallback' || !isSupabaseConfigured
                      ? dbStatus.message
                      : dbStatus.message}
                  </span>
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1E3A8A]" />
                  <span className="font-medium text-[#0F172A]">{session.displayName}</span>
                  <span className="text-[11px] text-[#475569]">({session.role})</span>
                  {session.lockedBranchCode && (
                    <span className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#1E3A8A]">
                      {session.lockedBranchCode}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#DC2626]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </header>

          <main className="mx-auto max-w-7xl px-6 py-6">
            <Dashboard session={session} />
          </main>
        </div>
      )}
    </ProtectedRoute>
  )
}

export default App
