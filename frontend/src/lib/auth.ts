import type { User } from '@supabase/supabase-js'
import { fetchBranchByCode } from './queries'
import { supabase } from './supabase'
import type { AuthSession } from '../types/auth'
import type { UserRole } from '../types/database'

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

async function mapSupabaseUser(user: User): Promise<AuthSession> {
  const role = resolveRole(user)
  const metaRestaurantCode =
    (user.app_metadata?.restaurant_code as string | undefined) ??
    (user.user_metadata?.restaurant_code as string | undefined)
  const metaBranchKey =
    (user.app_metadata?.branch_key as number | undefined) ??
    (user.user_metadata?.branch_key as number | undefined)
  const displayName =
    (user.user_metadata?.display_name as string | undefined) ??
    (role === 'owner' ? 'Head of Operations' : 'Kitchen Supervisor')

  let lockedBranchKey: number | null = null
  let lockedBranchCode: string | null = null

  if (role === 'kitchen_supervisor') {
    if (metaRestaurantCode) {
      lockedBranchCode = metaRestaurantCode.trim().toUpperCase()
      try {
        const branch = await fetchBranchByCode(lockedBranchCode)
        lockedBranchKey = branch?.branch_key ?? metaBranchKey ?? null
      } catch {
        lockedBranchKey = metaBranchKey ?? null
      }
    } else if (metaBranchKey) {
      lockedBranchKey = metaBranchKey
    }
  }

  return {
    userId: user.id,
    email: user.email ?? '',
    displayName,
    role,
    lockedBranchKey,
    lockedBranchCode,
    loggedInAt: new Date().toISOString(),
  }
}

export async function authenticateUser(email: string, password: string): Promise<AuthSession> {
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

  const session = await mapSupabaseUser(data.user)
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
  const session = await mapSupabaseUser(data.session.user)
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
