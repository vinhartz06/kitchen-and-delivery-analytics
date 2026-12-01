import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import type { AuthSession } from '../types/auth'
import type { UserRole } from '../types/database'
import { LoginPage } from './LoginPage'

interface ProtectedRouteProps {
  session: AuthSession | null
  allowedRoles?: UserRole[]
  onLoginSuccess: (session: AuthSession) => void
  children: ReactNode
}

export function ProtectedRoute({
  session,
  allowedRoles,
  onLoginSuccess,
  children,
}: ProtectedRouteProps) {
  if (!session) {
    return <LoginPage onLoginSuccess={onLoginSuccess} />
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return (
      <div className="mx-auto max-w-xl rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-6 text-[#DC2626]">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldAlert className="h-4 w-4" />
          <span>Access Denied (RBAC Policy)</span>
        </div>
        <p className="mt-1 text-xs">
          Role <span className="font-semibold">{session.role}</span> is not authorized to view this resource.
        </p>
      </div>
    )
  }

  return <>{children}</>
}
