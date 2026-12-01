import { useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  LogOut,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react'
import { ProtectedRoute } from './components/ProtectedRoute'
import {
  clearSession,
  getStoredSession,
  restoreSupabaseSession,
  switchSessionRole,
} from './lib/auth'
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
    let active = true
    checkDatabaseConnection()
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

  function handleRoleSwitch() {
    if (!session) return
    const nextRole = session.role === 'owner' ? 'kitchen_supervisor' : 'owner'
    setSession(switchSessionRole(session, nextRole))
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
                  <h1 className="text-base font-semibold tracking-tight text-[#0F172A]">
                    Kitchen &amp; Delivery Analytics
                  </h1>
                  <p className="text-xs text-[#475569]">
                    Enterprise Data System — Online Kitchen &amp; Delivery Analytics
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs ${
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
                  <span>{isSupabaseConfigured ? dbStatus.message : 'Set frontend/.env'}</span>
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1E3A8A]" />
                  <span className="font-medium text-[#0F172A]">{session.displayName}</span>
                  <span className="font-mono text-[11px] text-[#475569]">({session.role})</span>
                  {session.lockedBranchCode && (
                    <span className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#1E3A8A]">
                      {session.lockedBranchCode}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleRoleSwitch}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                  title="Demo Role Switcher"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-[#1E3A8A]" />
                  <span>Switch Role</span>
                </button>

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

          <main className="mx-auto max-w-7xl px-6 py-8">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                <BarChart3 className="h-4 w-4 text-[#1E3A8A]" />
                <span>Supabase Auth RBAC Session Active</span>
              </div>
              <p className="mt-1 text-sm text-[#475569]">
                Signed in as <code className="font-mono text-xs text-[#0F172A]">{session.email}</code>{' '}
                with governance role{' '}
                <code className="font-mono text-xs text-[#1E3A8A]">{session.role}</code>.
                {session.role === 'owner'
                  ? ' Financial metrics and PDF settlement audit are enabled.'
                  : ' Financial columns and PDF settlement audit are hidden per RLS policy.'}
              </p>
            </div>
          </main>
        </div>
      )}
    </ProtectedRoute>
  )
}

export default App
