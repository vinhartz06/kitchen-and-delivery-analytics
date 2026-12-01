import type { User } from '@supabase/supabase-js'
import { fetchBranchByCode } from './queries'
import { supabase } from './supabase'
import type { AuthSession, AuthSource } from '../types/auth'
import type { UserRole } from '../types/database'

const SESSION_KEY = 'eds_kda_session_v1'

interface FallbackAccount {
  email: string
  password: string
  displayName: string
  role: UserRole
  restaurantCode: string | null
}

const LOCAL_FALLBACK_ACCOUNTS: FallbackAccount[] = [
  {
    email: 'owner@kitchen.local',
    password: 'owner123',
    displayName: 'Head of Operations',
    role: 'owner',
    restaurantCode: null,
  },
  {
    email: 'supervisor.indores13@kitchen.local',
    password: 'supervisor123',
    displayName: 'Supervisor INDORES13',
    role: 'kitchen_supervisor',
    restaurantCode: 'INDORES13',
  },
  {
    email: 'supervisor.bangres18@kitchen.local',
    password: 'supervisor123',
    displayName: 'Supervisor BANGRES18',
    role: 'kitchen_supervisor',
    restaurantCode: 'BANGRES18',
  },
  {
    email: 'supervisor.chenres12@kitchen.local',
    password: 'supervisor123',
    displayName: 'Supervisor CHENRES12',
    role: 'kitchen_supervisor',
    restaurantCode: 'CHENRES12',
  },
]

function resolveRole(user: User): UserRole {
  const metaRole =
    (user.app_metadata?.role as string | undefined) ??
    (user.user_metadata?.role as string | undefined)
  if (metaRole === 'kitchen_supervisor' || metaRole === 'owner') {
    return metaRole
  }
  return user.email?.toLowerCase().includes('supervisor') ? 'kitchen_supervisor' : 'owner'
}

async function resolveBranchLock(
  role: UserRole,
  restaurantCode: string | null | undefined,
  fallbackBranchKey: number | null = null,
): Promise<{ lockedBranchKey: number | null; lockedBranchCode: string | null }> {
  if (role !== 'kitchen_supervisor') {
    return { lockedBranchKey: null, lockedBranchCode: null }
  }
  if (!restaurantCode) {
    return { lockedBranchKey: fallbackBranchKey, lockedBranchCode: null }
  }
  const code = restaurantCode.trim().toUpperCase()
  try {
    const branch = await fetchBranchByCode(code)
    return { lockedBranchKey: branch?.branch_key ?? fallbackBranchKey, lockedBranchCode: code }
  } catch {
    return { lockedBranchKey: fallbackBranchKey, lockedBranchCode: code }
  }
}

async function buildSession(params: {
  userId: string
  email: string
  displayName: string
  role: UserRole
  restaurantCode?: string | null
  branchKey?: number | null
  authSource: AuthSource
}): Promise<AuthSession> {
  const { lockedBranchKey, lockedBranchCode } = await resolveBranchLock(
    params.role,
    params.restaurantCode,
    params.branchKey ?? null,
  )
  const session: AuthSession = {
    userId: params.userId,
    email: params.email,
    displayName: params.displayName,
    role: params.role,
    lockedBranchKey,
    lockedBranchCode,
    authSource: params.authSource,
    loggedInAt: new Date().toISOString(),
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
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

  return buildSession({
    userId: user.id,
    email: user.email ?? '',
    displayName,
    role,
    restaurantCode: metaRestaurantCode,
    branchKey: metaBranchKey ?? null,
    authSource: 'supabase',
  })
}

export async function authenticateUser(email: string, password: string): Promise<AuthSession> {
  const cleanEmail = email.trim().toLowerCase()

  // Tier 1: Supabase Auth
  if (supabase) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      })
      if (!error && data.user) {
        return await mapSupabaseUser(data.user)
      }
    } catch {
      // Proceed to Tier 2 fallback if Supabase Auth is unreachable
    }

    // Tier 2: PostgreSQL app_users RPC (database/users.sql)
    try {
      const { data: rpcRows, error: rpcError } = await supabase.rpc('verify_local_login', {
        p_email: cleanEmail,
        p_password: password,
      })
      if (!rpcError && Array.isArray(rpcRows) && rpcRows.length > 0) {
        const row = rpcRows[0] as {
          user_id: number
          email: string
          display_name: string
          role: UserRole
          restaurant_code: string | null
        }
        return await buildSession({
          userId: `db_${row.user_id}`,
          email: row.email,
          displayName: row.display_name,
          role: row.role,
          restaurantCode: row.restaurant_code,
          authSource: 'db_rpc',
        })
      }
      // If RPC ran cleanly and returned 0 rows, credentials are invalid
      if (!rpcError && Array.isArray(rpcRows) && rpcRows.length === 0) {
        throw new Error('Invalid email or password.')
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'Invalid email or password.') {
        throw err
      }
      // Proceed to Tier 3 if RPC is not installed or Supabase is offline
    }
  }

  // Tier 3: Offline / Local Fallback
  const localMatch = LOCAL_FALLBACK_ACCOUNTS.find(
    (acc) => acc.email === cleanEmail && acc.password === password,
  )
  if (!localMatch) {
    throw new Error('Invalid email or password.')
  }

  return buildSession({
    userId: `local_${localMatch.email}`,
    email: localMatch.email,
    displayName: localMatch.displayName,
    role: localMatch.role,
    restaurantCode: localMatch.restaurantCode,
    authSource: 'local_fallback',
  })
}

export async function restoreSupabaseSession(): Promise<AuthSession | null> {
  const stored = getStoredSession()
  if (stored && (stored.authSource === 'db_rpc' || stored.authSource === 'local_fallback')) {
    return stored
  }
  if (!supabase) return stored
  try {
    const { data } = await supabase.auth.getSession()
    if (!data.session?.user) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
    return await mapSupabaseUser(data.session.user)
  } catch {
    return stored
  }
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
    try {
      await supabase.auth.signOut()
    } catch {
      // Ignore signOut errors when offline
    }
  }
}
