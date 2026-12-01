import { supabase } from './supabase'
import type {
  DimBranch,
  EtlQualityLogRow,
  OwnerOrderRow,
  SettlementAuditRow,
  SupervisorOrderRow,
  UserRole,
} from '../types/database'

export interface OrderFilters {
  branchKey?: number | null
  dateFrom?: string
  dateTo?: string
  weather?: string
  traffic?: string
}

const LOCAL_API_URL =
  (import.meta.env.VITE_LOCAL_API_URL as string | undefined) ?? 'http://127.0.0.1:8000'

function requireClient() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.',
    )
  }
  return supabase
}

async function fetchLocalApi<T>(
  path: string,
  role: UserRole = 'kitchen_supervisor',
  branchKey?: number | null,
): Promise<T> {
  const headers: Record<string, string> = { 'X-EDS-Role': role }
  if (branchKey) {
    headers['X-EDS-Branch-Key'] = String(branchKey)
  }
  const res = await fetch(`${LOCAL_API_URL}${path}`, { headers })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error ?? `Local API error (${res.status})`)
  }
  return (await res.json()) as T
}

export async function checkDatabaseConnection(
  useFallback = false,
): Promise<{ ok: boolean; message: string }> {
  if (useFallback || !supabase) {
    try {
      const res = await fetch(`${LOCAL_API_URL}/api/health`)
      if (!res.ok) {
        return { ok: false, message: 'Start python scripts/local_api.py' }
      }
      return { ok: true, message: 'Connected to Local PostgreSQL' }
    } catch {
      return { ok: false, message: 'Start python scripts/local_api.py' }
    }
  }
  const { error } = await supabase.from('dim_branch').select('branch_key').limit(1)
  if (error) {
    return { ok: false, message: error.message }
  }
  return { ok: true, message: 'Connected to Supabase' }
}

export async function fetchBranchByCode(restaurantCode: string): Promise<DimBranch | null> {
  const code = restaurantCode.trim().toUpperCase()
  if (!supabase) {
    const rows = await fetchLocalApi<DimBranch[]>(
      `/api/branches?code=${encodeURIComponent(code)}`,
      'owner',
    )
    return rows[0] ?? null
  }
  const { data, error } = await supabase
    .from('dim_branch')
    .select('branch_key, restaurant_code, city_type, latitude, longitude')
    .eq('restaurant_code', code)
    .maybeSingle()

  if (error) throw error
  return (data as DimBranch | null) ?? null
}

export async function fetchBranches(
  lockedBranchKey?: number | null,
  useFallback = false,
): Promise<DimBranch[]> {
  if (useFallback || !supabase) {
    return fetchLocalApi<DimBranch[]>(
      '/api/branches',
      lockedBranchKey ? 'kitchen_supervisor' : 'owner',
      lockedBranchKey,
    )
  }

  let query = supabase
    .from('dim_branch')
    .select('branch_key, restaurant_code, city_type, latitude, longitude')
    .order('restaurant_code', { ascending: true })

  if (lockedBranchKey) {
    query = query.eq('branch_key', lockedBranchKey)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as DimBranch[]
}

export async function fetchOrdersByRole(
  role: UserRole,
  filters: OrderFilters = {},
  useFallback = false,
  maxRows = 10000,
): Promise<SupervisorOrderRow[] | OwnerOrderRow[]> {
  if (useFallback || !supabase) {
    const params = new URLSearchParams()
    if (filters.branchKey) params.set('branchKey', String(filters.branchKey))
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom)
    if (filters.dateTo) params.set('dateTo', filters.dateTo)
    if (filters.weather && filters.weather !== 'ALL') params.set('weather', filters.weather)
    if (filters.traffic && filters.traffic !== 'ALL') params.set('traffic', filters.traffic)
    params.set('limit', String(maxRows))
    return fetchLocalApi<SupervisorOrderRow[] | OwnerOrderRow[]>(
      `/api/orders?${params.toString()}`,
      role,
      filters.branchKey,
    )
  }

  const client = requireClient()
  // Governance enforcement: kitchen_supervisor strictly queries non-financial view
  const viewName = role === 'owner' ? 'vw_owner_orders' : 'vw_kitchen_supervisor_orders'
  const pageSize = 1000
  const allRows: Array<SupervisorOrderRow | OwnerOrderRow> = []

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    let query = client
      .from(viewName)
      .select('*')
      .order('date_key', { ascending: false })
      .order('order_id', { ascending: false })
      .range(offset, offset + pageSize - 1)

    if (filters.branchKey) {
      query = query.eq('branch_key', filters.branchKey)
    }
    if (filters.dateFrom) {
      query = query.gte('order_date', filters.dateFrom)
    }
    if (filters.dateTo) {
      query = query.lte('order_date', filters.dateTo)
    }
    if (filters.weather && filters.weather !== 'ALL') {
      query = query.eq('weather_condition', filters.weather)
    }
    if (filters.traffic && filters.traffic !== 'ALL') {
      query = query.eq('traffic_density', filters.traffic)
    }

    const { data, error } = await query
    if (error) throw error
    const batch = (data ?? []) as Array<SupervisorOrderRow | OwnerOrderRow>
    allRows.push(...batch)
    if (batch.length < pageSize) break
  }

  return allRows as SupervisorOrderRow[] | OwnerOrderRow[]
}

export async function fetchSettlementAudit(
  role: UserRole,
  branchKey?: number | null,
  useFallback = false,
): Promise<SettlementAuditRow[]> {
  if (role !== 'owner') {
    return []
  }
  if (useFallback || !supabase) {
    const qs = branchKey ? `?branchKey=${branchKey}` : ''
    return fetchLocalApi<SettlementAuditRow[]>(`/api/settlements${qs}`, role)
  }

  const client = requireClient()
  let query = client
    .from('vw_owner_settlement_audit')
    .select('*')
    .order('week_number', { ascending: true })
    .order('restaurant_code', { ascending: true })

  if (branchKey) {
    query = query.eq('branch_key', branchKey)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as SettlementAuditRow[]
}

export async function fetchQualityLogs(useFallback = false): Promise<EtlQualityLogRow[]> {
  if (useFallback || !supabase) {
    return fetchLocalApi<EtlQualityLogRow[]>('/api/quality-logs', 'owner')
  }

  const client = requireClient()
  const { data, error } = await client
    .from('etl_quality_logs')
    .select('*')
    .order('run_id', { ascending: false })
    .limit(50)

  if (error) throw error
  return (data ?? []) as EtlQualityLogRow[]
}
