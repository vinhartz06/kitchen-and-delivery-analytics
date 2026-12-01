import type { UserRole } from './database'

export type AuthSource = 'supabase' | 'local_fallback'

export interface AuthSession {
  userId: string
  email: string
  displayName: string
  role: UserRole
  lockedBranchKey: number | null
  lockedBranchCode: string | null
  authSource: AuthSource
  loggedInAt: string
}
