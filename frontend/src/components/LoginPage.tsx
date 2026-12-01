import { useState, type FormEvent } from 'react'
import { AlertCircle, Lock, ShieldCheck, UtensilsCrossed } from 'lucide-react'
import { authenticateUser } from '../lib/auth'
import type { AuthSession } from '../types/auth'

interface LoginPageProps {
  onLoginSuccess: (session: AuthSession) => void
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const session = await authenticateUser(email, password)
      onLoginSuccess(session)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-10 text-[#0F172A]">
      <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-white p-8">
        <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E3A8A]">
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

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[#0F172A]">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#1E3A8A]"
              placeholder="name@company.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-[#0F172A]">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#1E3A8A]"
              placeholder="Enter your password"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#1E3A8A] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            <span>{loading ? 'Signing in...' : 'Sign In to Dashboard'}</span>
          </button>
        </form>

        <div className="mt-6 border-t border-[#E2E8F0] pt-4">
          <div className="flex items-start gap-2 text-xs text-[#475569]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
            <p>
              Authenticated via <span className="font-medium text-[#0F172A]">Supabase Auth</span>.
              Each <span className="font-medium text-[#0F172A]">kitchen_supervisor</span> account is
              automatically scoped to its assigned branch.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
