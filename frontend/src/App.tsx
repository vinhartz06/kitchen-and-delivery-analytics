import { useEffect, useState } from 'react'
import { BarChart3, CheckCircle2, Database, ShieldCheck, UtensilsCrossed, AlertCircle } from 'lucide-react'
import { checkDatabaseConnection } from './lib/queries'
import { isSupabaseConfigured } from './lib/supabase'

export function App() {
  const [dbStatus, setDbStatus] = useState<{ state: 'checking' | 'ok' | 'error'; message: string }>({
    state: 'checking',
    message: 'Checking Supabase connection...',
  })

  useEffect(() => {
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
  }, [])

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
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
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Supabase Direct Connection Ready (Task 5.2)
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            Direct <code className="font-mono text-xs text-[#0F172A]">@supabase/supabase-js</code>{' '}
            client and role-based query views are configured for Vercel deployment with no backend.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-[#E2E8F0] bg-[#ECFDF5]/40 p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#059669]">
                <Database className="h-4 w-4" />
                <span>Done: Task 5.2</span>
              </div>
              <p className="mt-1 text-xs text-[#475569]">
                Role-aware queries via <code className="font-mono">vw_owner_orders</code> and{' '}
                <code className="font-mono">vw_kitchen_supervisor_orders</code>.
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
                <ShieldCheck className="h-4 w-4" />
                <span>Next: Task 5.3</span>
              </div>
              <p className="mt-1 text-xs text-[#475569]">
                RBAC Multi-Layer Login (owner vs kitchen_supervisor).
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
                <BarChart3 className="h-4 w-4" />
                <span>Next: Task 5.4</span>
              </div>
              <p className="mt-1 text-xs text-[#475569]">
                6 mandatory operational, quality, and PDF audit dashboard modules.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default App
