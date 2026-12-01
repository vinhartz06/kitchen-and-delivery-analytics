import type { UserRole } from './database'

export interface AuthSession {
  userId: string
  email: string
  displayName: string
  role: UserRole
  lockedBranchKey: number | null
  lockedBranchCode: string | null
  loggedInAt: string
}
