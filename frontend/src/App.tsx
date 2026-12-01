import { BarChart3, Database, ShieldCheck, UtensilsCrossed } from 'lucide-react'

export function App() {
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
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs text-[#475569]">
            Task 5.1 Ready
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Frontend Foundation Initialized
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            React, TypeScript, Tailwind CSS (Light Mode), Lucide Icons, and Recharts are configured.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
                <Database className="h-4 w-4" />
                <span>Next: Task 5.2</span>
              </div>
              <p className="mt-1 text-xs text-[#475569]">
                PostgreSQL / Supabase connection layer with RLS role enforcement.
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
