import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { AuthSession } from '../types/auth'
import type { DimBranch, UserRole } from '../types/database'

const SESSION_KEY = 'eds_kda_session_v1'

function resolveRole(user: User): UserRole {
  const metaRole =
    (user.app_metadata?.role as string | undefined) ??
    (user.user_metadata?.role as string | undefined)
  if (metaRole === 'kitchen_supervisor' || metaRole === 'owner') {
    return metaRole
  }
  return user.email?.toLowerCase().includes('supervisor') ? 'kitchen_supervisor' : 'owner'
}

function mapSupabaseUser(user: User, branch: DimBranch | null = null): AuthSession {
  const role = resolveRole(user)
  const metaBranchKey = user.user_metadata?.branch_key as number | undefined
  const metaBranchCode = user.user_metadata?.branch_code as string | undefined
  const displayName =
    (user.user_metadata?.display_name as string | undefined) ??
    (role === 'owner' ? 'Head of Operations' : 'Kitchen Supervisor')

  return {
    userId: user.id,
    email: user.email ?? '',
    displayName,
    role,
    lockedBranchKey:
      role === 'kitchen_supervisor' ? (branch?.branch_key ?? metaBranchKey ?? null) : null,
    lockedBranchCode:
      role === 'kitchen_supervisor' ? (branch?.restaurant_code ?? metaBranchCode ?? null) : null,
    loggedInAt: new Date().toISOString(),
  }
}

export async function authenticateUser(
  email: string,
  password: string,
  branch: DimBranch | null = null,
): Promise<AuthSession> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.',
    )
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })

  if (error || !data.user) {
    throw new Error(error?.message ?? 'Invalid email or password.')
  }

  const session = mapSupabaseUser(data.user, branch)
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
}

export async function restoreSupabaseSession(): Promise<AuthSession | null> {
  if (!supabase) return getStoredSession()
  const { data } = await supabase.auth.getSession()
  if (!data.session?.user) {
    localStorage.removeItem(SESSION_KEY)
    return null
  }
  const stored = getStoredSession()
  const session = mapSupabaseUser(data.session.user)
  if (stored && stored.userId === session.userId && stored.lockedBranchKey) {
    session.lockedBranchKey = stored.lockedBranchKey
    session.lockedBranchCode = stored.lockedBranchCode
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
}

export function getStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthSession
    if (parsed.role !== 'owner' && parsed.role !== 'kitchen_supervisor') return null
    return parsed
  } catch {
    return null
  }
}

export async function clearSession(): Promise<void> {
  localStorage.removeItem(SESSION_KEY)
  if (supabase) {
    await supabase.auth.signOut()
  }
}

export function switchSessionRole(
  current: AuthSession,
  nextRole: UserRole,
  branch: DimBranch | null = null,
): AuthSession {
  const updated: AuthSession = {
    ...current,
    displayName: nextRole === 'owner' ? 'Head of Operations' : 'Kitchen Supervisor',
    role: nextRole,
    lockedBranchKey: nextRole === 'kitchen_supervisor' && branch ? branch.branch_key : null,
    lockedBranchCode: nextRole === 'kitchen_supervisor' && branch ? branch.restaurant_code : null,
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(updated))
  return updated
}
